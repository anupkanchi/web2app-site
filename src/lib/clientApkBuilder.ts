// Pure-browser binary APK compiler, zipaligner, and v1+v2+v3 APK Signer.
// Mirrors server/apkBuilder.ts using WebCrypto + Uint8Array + Canvas/PNG encoding
// so static deployments (e.g., www.web2app.site) produce genuine installable APKs
// with custom user icons and zero backend dependency.

export interface ClientApkBuildConfig {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  websiteUrl: string;
  minSdk: number;
  targetSdk: number;
  orientation: 'portrait' | 'landscape' | 'auto' | string;
  splashBgColor?: string;
  iconPngBytes?: Uint8Array | null;
  iconRoundPngBytes?: Uint8Array | null;
  permissions?: {
    camera?: boolean;
    microphone?: boolean;
    location?: boolean;
    photos?: boolean;
    notifications?: boolean;
    storage?: boolean;
  };
}

const textEncoder = new TextEncoder();

function toArrayBufferU8(u8: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(u8.byteLength));
  copy.set(u8);
  return copy;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function asciiBytes(s: string): Uint8Array {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}

function utf8Bytes(s: string): Uint8Array {
  return textEncoder.encode(s);
}

function utf16LeBytes(s: string): Uint8Array {
  const b = new Uint8Array(s.length * 2);
  const dv = new DataView(b.buffer);
  for (let i = 0; i < s.length; i++) {
    dv.setUint16(i * 2, s.charCodeAt(i), true);
  }
  return b;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}

// IEEE 802.3 CRC-32 table
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(buf: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

async function sha1(data: Uint8Array): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-1', toArrayBufferU8(data));
  return new Uint8Array(buf);
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest('SHA-256', toArrayBufferU8(data));
  return new Uint8Array(buf);
}

async function deflateRawIfSupported(data: Uint8Array): Promise<{ compressed: Uint8Array; method: number }> {
  if (typeof CompressionStream === 'undefined' || data.length === 0) {
    return { compressed: data, method: 0 };
  }
  let writer: WritableStreamDefaultWriter<Uint8Array<ArrayBuffer>> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const cs = new CompressionStream('deflate-raw');
    writer = cs.writable.getWriter();
    // Drain readable concurrently with write/close to avoid TransformStream backpressure deadlock (>64KB)
    const readPromise = new Response(cs.readable).arrayBuffer();
    const writePromise = (async () => {
      await writer!.write(toArrayBufferU8(data));
      await writer!.close();
    })();
    const out = await Promise.race([
      Promise.all([readPromise, writePromise]).then(([buf]) => buf),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('deflate-raw timeout')), 1500);
      }),
    ]);
    const compressed = new Uint8Array(out);
    if (compressed.length > 0 && compressed.length < data.length) {
      return { compressed, method: 8 };
    }
  } catch {
    try {
      writer?.abort().catch(() => {});
    } catch {
      // ignore
    }
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
  return { compressed: data, method: 0 };
}

// ---------------------------------------------------------------------------
// WebCrypto RSA-2048 Keystore & Self-Signed X.509 v3 Certificate + PKCS#7
// ---------------------------------------------------------------------------
interface ClientSigningCredentials {
  privateKey: CryptoKey;
  publicKeyDer: Uint8Array;
  certificateDer: Uint8Array;
}

let cachedClientCreds: ClientSigningCredentials | null = null;

function derLength(len: number): Uint8Array {
  if (len < 0x80) return new Uint8Array([len]);
  const bytes: number[] = [];
  let tmp = len;
  while (tmp > 0) {
    bytes.unshift(tmp & 0xff);
    tmp >>>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Uint8Array): Uint8Array {
  return concatBytes(new Uint8Array([tag]), derLength(content.length), content);
}

function derSequence(...items: Uint8Array[]): Uint8Array {
  return derTag(0x30, concatBytes(...items));
}

function derSet(...items: Uint8Array[]): Uint8Array {
  return derTag(0x31, concatBytes(...items));
}

function derOid(oidStr: string): Uint8Array {
  const parts = oidStr.split('.').map(Number);
  const bytes: number[] = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let v = parts[i];
    if (v === 0) {
      bytes.push(0);
      continue;
    }
    const enc: number[] = [];
    while (v > 0) {
      enc.unshift((v & 0x7f) | (enc.length > 0 ? 0x80 : 0));
      v >>>= 7;
    }
    bytes.push(...enc);
  }
  return derTag(0x06, new Uint8Array(bytes));
}

function derInteger(buf: Uint8Array): Uint8Array {
  let b = buf;
  while (b.length > 1 && b[0] === 0x00 && (b[1] & 0x80) === 0) {
    b = b.subarray(1);
  }
  if (b[0] & 0x80) {
    b = concatBytes(new Uint8Array([0x00]), b);
  }
  return derTag(0x02, b);
}

function derIntValue(val: number): Uint8Array {
  if (val === 0) return derTag(0x02, new Uint8Array([0x00]));
  const bytes: number[] = [];
  let tmp = val;
  while (tmp > 0) {
    bytes.unshift(tmp & 0xff);
    tmp >>>= 8;
  }
  return derInteger(new Uint8Array(bytes));
}

function derUtf8(str: string): Uint8Array {
  return derTag(0x0c, utf8Bytes(str));
}

function derUtcTime(date: Date): Uint8Array {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yy = pad(date.getUTCFullYear() % 100);
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derTag(0x17, asciiBytes(`${yy}${mm}${dd}${hh}${mi}${ss}Z`));
}

function derGeneralizedTime(date: Date): Uint8Array {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = String(date.getUTCFullYear());
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derTag(0x18, asciiBytes(`${yyyy}${mm}${dd}${hh}${mi}${ss}Z`));
}

function derBitString(buf: Uint8Array): Uint8Array {
  return derTag(0x03, concatBytes(new Uint8Array([0x00]), buf));
}

function derOctetString(buf: Uint8Array): Uint8Array {
  return derTag(0x04, buf);
}

function derContext(num: number, content: Uint8Array, constructed = true): Uint8Array {
  return derTag((constructed ? 0xa0 : 0x80) | num, content);
}

async function rsaSignSha256(privateKey: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const sig = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, toArrayBufferU8(data));
  return new Uint8Array(sig);
}

const CLIENT_KEYSTORE_STORAGE_KEY = 'web2app_client_apk_keystore_v1';

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getClientSigningCredentials(): Promise<ClientSigningCredentials> {
  if (cachedClientCreds) return cachedClientCreds;

  // Attempt to load persisted browser signing keystore so app updates (v1.0.0 -> v1.0.1)
  // use the exact same RSA certificate and install cleanly as an update on Android.
  try {
    if (typeof localStorage !== 'undefined') {
      const storedRaw = localStorage.getItem(CLIENT_KEYSTORE_STORAGE_KEY);
      if (storedRaw) {
        const parsed = JSON.parse(storedRaw);
        if (parsed?.privateKeyJwk && parsed?.publicKeyBase64 && parsed?.certificateBase64) {
          const privateKey = await crypto.subtle.importKey(
            'jwk',
            parsed.privateKeyJwk,
            { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
            true,
            ['sign']
          );
          cachedClientCreds = {
            privateKey,
            publicKeyDer: base64ToBytes(parsed.publicKeyBase64),
            certificateDer: base64ToBytes(parsed.certificateBase64),
          };
          return cachedClientCreds;
        }
      }
    }
  } catch {
    // Regenerate cleanly if stored keystore was corrupted or unavailable
  }

  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );

  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
  const sha256WithRsaAlgId = derSequence(derOid('1.2.840.113549.1.1.11'), derTag(0x05, new Uint8Array(0)));
  const rdn = (oid: string, val: string) => derSet(derSequence(derOid(oid), derUtf8(val)));
  const subjectName = derSequence(
    rdn('2.5.4.3', 'Web2App Studio Release'),
    rdn('2.5.4.10', 'Web2App Studio'),
    rdn('2.5.4.6', 'US')
  );

  const serialBytes = new Uint8Array(16);
  crypto.getRandomValues(serialBytes);
  const serialNumber = derInteger(serialBytes);

  const notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  const notAfter = new Date(Date.now() + 25 * 365 * 24 * 3600 * 1000);
  const validity = derSequence(
    notBefore.getUTCFullYear() >= 2050 ? derGeneralizedTime(notBefore) : derUtcTime(notBefore),
    notAfter.getUTCFullYear() >= 2050 ? derGeneralizedTime(notAfter) : derUtcTime(notAfter)
  );

  const tbsCertificate = derSequence(
    derContext(0, derIntValue(2)),
    serialNumber,
    sha256WithRsaAlgId,
    subjectName,
    validity,
    subjectName,
    spki
  );

  const signature = await rsaSignSha256(keyPair.privateKey, tbsCertificate);
  const certificateDer = derSequence(tbsCertificate, sha256WithRsaAlgId, derBitString(signature));

  try {
    if (typeof localStorage !== 'undefined') {
      const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
      localStorage.setItem(
        CLIENT_KEYSTORE_STORAGE_KEY,
        JSON.stringify({
          privateKeyJwk,
          publicKeyBase64: bytesToBase64(spki),
          certificateBase64: bytesToBase64(certificateDer),
        })
      );
    }
  } catch {
    // Non-fatal in restricted storage environments
  }

  cachedClientCreds = {
    privateKey: keyPair.privateKey,
    publicKeyDer: spki,
    certificateDer,
  };
  return cachedClientCreds;
}

function extractIssuerAndSerialFromCert(certDer: Uint8Array): { issuer: Uint8Array; serial: Uint8Array } {
  const readLen = (buf: Uint8Array, offset: number): { len: number; next: number } => {
    const first = buf[offset];
    if (first < 0x80) return { len: first, next: offset + 1 };
    const count = first & 0x7f;
    let len = 0;
    for (let i = 0; i < count; i++) {
      len = (len << 8) | buf[offset + 1 + i];
    }
    return { len, next: offset + 1 + count };
  };
  const readTlv = (buf: Uint8Array, offset: number) => {
    const tag = buf[offset];
    const { len, next } = readLen(buf, offset + 1);
    return { tag, start: offset, end: next + len, valueStart: next, valueEnd: next + len };
  };

  const outer = readTlv(certDer, 0);
  const tbs = readTlv(certDer, outer.valueStart);
  let cursor = tbs.valueStart;
  if (certDer[cursor] === 0xa0) {
    cursor = readTlv(certDer, cursor).end;
  }
  const serialTlv = readTlv(certDer, cursor);
  const serial = certDer.subarray(serialTlv.start, serialTlv.end);
  cursor = serialTlv.end;
  const sigAlgTlv = readTlv(certDer, cursor);
  cursor = sigAlgTlv.end;
  const issuerTlv = readTlv(certDer, cursor);
  const issuer = certDer.subarray(issuerTlv.start, issuerTlv.end);
  return { issuer, serial };
}

async function buildPkcs7CertRsa(certSfBytes: Uint8Array, creds: ClientSigningCredentials): Promise<Uint8Array> {
  const { issuer, serial } = extractIssuerAndSerialFromCert(creds.certificateDer);
  const sha256Oid = derSequence(derOid('2.16.840.1.101.3.4.2.1'), derTag(0x05, new Uint8Array(0)));
  const rsaEncryptionOid = derSequence(derOid('1.2.840.113549.1.1.1'), derTag(0x05, new Uint8Array(0)));
  const dataOid = derOid('1.2.840.113549.1.7.1');
  const signedDataOid = derOid('1.2.840.113549.1.7.2');

  const signatureBytes = await rsaSignSha256(creds.privateKey, certSfBytes);

  const signerInfo = derSequence(
    derIntValue(1),
    derSequence(issuer, serial),
    sha256Oid,
    rsaEncryptionOid,
    derOctetString(signatureBytes)
  );

  const signedData = derSequence(
    derIntValue(1),
    derSet(sha256Oid),
    derSequence(dataOid),
    derContext(0, creds.certificateDer),
    derSet(signerInfo)
  );

  return derSequence(signedDataOid, derContext(0, signedData));
}

// ---------------------------------------------------------------------------
// PNG Fallback Generator (Valid 192x192 uncompressed/deflate RGBA PNG)
// ---------------------------------------------------------------------------
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 79,
      parseInt(clean.slice(2, 4), 16) || 70,
      parseInt(clean.slice(4, 6), 16) || 229,
    ];
  }
  return [79, 70, 229];
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBuf = asciiBytes(type);
  const lenBuf = new Uint8Array(4);
  new DataView(lenBuf.buffer).setUint32(0, data.length, false);
  const crcInput = concatBytes(typeBuf, data);
  const crcBuf = new Uint8Array(4);
  new DataView(crcBuf.buffer).setUint32(0, crc32(crcInput), false);
  return concatBytes(lenBuf, typeBuf, data, crcBuf);
}

async function zlibDeflateForPng(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined' && raw.length > 0) {
    let writer: WritableStreamDefaultWriter<Uint8Array<ArrayBuffer>> | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const cs = new CompressionStream('deflate');
      writer = cs.writable.getWriter();
      // Start reading BEFORE writing/closing so 147KB+ PNG buffers never deadlock TransformStream
      const readPromise = new Response(cs.readable).arrayBuffer();
      const writePromise = (async () => {
        await writer!.write(toArrayBufferU8(raw));
        await writer!.close();
      })();
      const out = await Promise.race([
        Promise.all([readPromise, writePromise]).then(([buf]) => buf),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('png deflate timeout')), 1500);
        }),
      ]);
      const deflated = new Uint8Array(out);
      if (deflated.length > 8) {
        return deflated;
      }
    } catch {
      try {
        writer?.abort().catch(() => {});
      } catch {
        // ignore
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  // Valid uncompressed zlib wrapper (RFC 1950 + stored DEFLATE blocks)
  const blocks: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  const MAX_BLK = 65535;
  for (let off = 0; off < raw.length; off += MAX_BLK) {
    const slice = raw.subarray(off, Math.min(off + MAX_BLK, raw.length));
    const isFinal = off + slice.length >= raw.length ? 1 : 0;
    const hdr = new Uint8Array(5);
    const dv = new DataView(hdr.buffer);
    hdr[0] = isFinal;
    dv.setUint16(1, slice.length, true);
    dv.setUint16(3, (~slice.length) & 0xffff, true);
    blocks.push(hdr, slice);
  }
  const adl = adler32(raw);
  const trailer = new Uint8Array(4);
  new DataView(trailer.buffer).setUint32(0, adl, false);
  blocks.push(trailer);
  return concatBytes(...blocks);
}

export async function generateClientLauncherIconPng(bgHex = '#4F46E5', size = 192): Promise<Uint8Array> {
  const [r0, g0, b0] = hexToRgb(bgHex);
  const raw = new Uint8Array(size * (1 + size * 4));
  const half = size / 2;
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = Math.max(Math.abs(x - half + 0.5) - (half - radius), 0);
      const dy = Math.max(Math.abs(y - half + 0.5) - (half - radius), 0);
      if (dx * dx + dy * dy > radius * radius) continue;

      const t = y / size;
      let r = Math.min(255, Math.round(r0 * (1 - 0.15 * t) + 30 * (1 - t)));
      let g = Math.min(255, Math.round(g0 * (1 - 0.15 * t) + 40 * (1 - t)));
      let b = Math.min(255, Math.round(b0 * (1 - 0.1 * t) + 25 * (1 - t)));

      const distCenter = Math.hypot(x - half + 0.5, y - half + 0.5);
      if ((distCenter > size * 0.24 && distCenter < size * 0.29) || distCenter <= size * 0.13) {
        r = 255;
        g = 255;
        b = 255;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, size, false);
  dv.setUint32(4, size, false);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const idat = await zlibDeflateForPng(raw);
  return concatBytes(
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', new Uint8Array(0))
  );
}

// ---------------------------------------------------------------------------
// Sanitize Package Name + UTF-16LE String Pool
// ---------------------------------------------------------------------------
export function sanitizePackageName(raw: string): string {
  const cleaned = (raw || 'com.web2app.app')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  const parts = cleaned
    .split('.')
    .map((seg) => (/^[a-z]/.test(seg) ? seg : `a${seg}`))
    .filter(Boolean);
  if (parts.length < 2) return 'com.web2app.app';
  return parts.join('.');
}

function encodeStringPoolUtf16(strings: string[]): Uint8Array {
  const stringBuffers = strings.map((s) => {
    const utf16 = utf16LeBytes(s);
    const lenPrefix = new Uint8Array(2);
    new DataView(lenPrefix.buffer).setUint16(0, s.length, true);
    return concatBytes(lenPrefix, utf16, new Uint8Array([0x00, 0x00]));
  });

  const offsets = new Uint8Array(strings.length * 4);
  const offDv = new DataView(offsets.buffer);
  let curOffset = 0;
  for (let i = 0; i < stringBuffers.length; i++) {
    offDv.setUint32(i * 4, curOffset, true);
    curOffset += stringBuffers[i].length;
  }

  let dataBlock = concatBytes(...stringBuffers);
  const pad = (4 - (dataBlock.length % 4)) % 4;
  if (pad > 0) dataBlock = concatBytes(dataBlock, new Uint8Array(pad));

  const headerSize = 28;
  const stringsStart = headerSize + offsets.length;
  const totalSize = stringsStart + dataBlock.length;

  const header = new Uint8Array(headerSize);
  const dv = new DataView(header.buffer);
  dv.setUint16(0, 0x0001, true);
  dv.setUint16(2, headerSize, true);
  dv.setUint32(4, totalSize, true);
  dv.setUint32(8, strings.length, true);
  dv.setUint32(12, 0, true);
  dv.setUint32(16, 0, true);
  dv.setUint32(20, stringsStart, true);
  dv.setUint32(24, 0, true);

  return concatBytes(header, offsets, dataBlock);
}

// ---------------------------------------------------------------------------
// Binary AndroidManifest.xml (AXML) Encoder
// ---------------------------------------------------------------------------
interface XmlAttr {
  ns: string | null;
  name: string;
  valueType: number;
  rawValue?: string;
  intValue: number;
}

const ANDROID_NS = 'http://schemas.android.com/apk/res/android';

const RESOURCE_ATTRS: Array<[string, number]> = [
  ['theme', 0x01010000],
  ['label', 0x01010001],
  ['icon', 0x01010002],
  ['name', 0x01010003],
  ['exported', 0x01010010],
  ['screenOrientation', 0x0101001e],
  ['configChanges', 0x0101001f],
  ['minSdkVersion', 0x0101020c],
  ['versionCode', 0x0101021b],
  ['versionName', 0x0101021c],
  ['targetSdkVersion', 0x01010270],
  ['allowBackup', 0x01010280],
  ['hardwareAccelerated', 0x010102d3],
  ['supportsRtl', 0x010103af],
  ['usesCleartextTraffic', 0x010104ec],
  ['roundIcon', 0x0101052c],
  ['compileSdkVersion', 0x01010572],
  ['compileSdkVersionCodename', 0x01010573],
];

function encodeBinaryAndroidManifest(cfg: ClientApkBuildConfig): Uint8Array {
  const pkg = sanitizePackageName(cfg.packageName);
  const versionCode = Math.max(1, Math.floor(cfg.versionCode || 1));
  const versionName = cfg.versionName || '1.0.0';
  const minSdk = Math.max(21, Math.min(35, cfg.minSdk || 24));
  const targetSdk = Math.max(minSdk, Math.min(35, cfg.targetSdk || 35));
  const orientationInt =
    cfg.orientation === 'landscape' ? 0 : cfg.orientation === 'auto' || cfg.orientation === 'both' ? -1 : 1;
  const allowCleartext = /^http:\/\//i.test(cfg.websiteUrl || '') ? 0xffffffff : 0x00000000;

  const permissions = ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE'];
  if (cfg.permissions?.camera) permissions.push('android.permission.CAMERA');
  if (cfg.permissions?.microphone) permissions.push('android.permission.RECORD_AUDIO');
  if (cfg.permissions?.location) permissions.push('android.permission.ACCESS_FINE_LOCATION');
  if (cfg.permissions?.notifications) permissions.push('android.permission.POST_NOTIFICATIONS');
  if (cfg.permissions?.storage || cfg.permissions?.photos) {
    permissions.push('android.permission.READ_EXTERNAL_STORAGE');
  }

  const strings: string[] = RESOURCE_ATTRS.map(([name]) => name);
  const strMap = new Map<string, number>();
  strings.forEach((s, i) => strMap.set(s, i));

  const intern = (s: string): number => {
    const existing = strMap.get(s);
    if (existing !== undefined) return existing;
    const idx = strings.length;
    strings.push(s);
    strMap.set(s, idx);
    return idx;
  };

  const nsPrefixIdx = intern('android');
  const nsUriIdx = intern(ANDROID_NS);
  const chunks: Uint8Array[] = [];
  let lineNo = 1;

  const pushNsChunk = (type: number) => {
    const buf = new Uint8Array(24);
    const dv = new DataView(buf.buffer);
    dv.setUint16(0, type, true);
    dv.setUint16(2, 16, true);
    dv.setUint32(4, 24, true);
    dv.setUint32(8, lineNo++, true);
    dv.setInt32(12, -1, true);
    dv.setInt32(16, nsPrefixIdx, true);
    dv.setInt32(20, nsUriIdx, true);
    chunks.push(buf);
  };

  const pushStartElem = (tagName: string, attrs: XmlAttr[]) => {
    const tagIdx = intern(tagName);
    const prepared = attrs
      .map((a) => {
        const nsIdx = a.ns ? intern(a.ns) : -1;
        const nameIdx = intern(a.name);
        const rawIdx = a.valueType === 0x03 && a.rawValue !== undefined ? intern(a.rawValue) : -1;
        const dataVal = a.valueType === 0x03 ? rawIdx : a.intValue;
        return { nsIdx, nameIdx, rawIdx, valueType: a.valueType, dataVal };
      })
      .sort((a, b) => (a.nsIdx !== b.nsIdx ? a.nsIdx - b.nsIdx : a.nameIdx - b.nameIdx));

    const totalSize = 36 + prepared.length * 20;
    const buf = new Uint8Array(totalSize);
    const dv = new DataView(buf.buffer);
    dv.setUint16(0, 0x0102, true);
    dv.setUint16(2, 16, true);
    dv.setUint32(4, totalSize, true);
    dv.setUint32(8, lineNo++, true);
    dv.setInt32(12, -1, true);
    dv.setInt32(16, -1, true);
    dv.setInt32(20, tagIdx, true);
    dv.setUint16(24, 20, true);
    dv.setUint16(26, 20, true);
    dv.setUint16(28, prepared.length, true);
    dv.setUint16(30, 0, true);
    dv.setUint16(32, 0, true);
    dv.setUint16(34, 0, true);

    for (let i = 0; i < prepared.length; i++) {
      const a = prepared[i];
      const off = 36 + i * 20;
      dv.setInt32(off, a.nsIdx, true);
      dv.setInt32(off + 4, a.nameIdx, true);
      dv.setInt32(off + 8, a.rawIdx, true);
      dv.setUint16(off + 12, 8, true);
      buf[off + 14] = 0;
      buf[off + 15] = a.valueType & 0xff;
      dv.setInt32(off + 16, a.dataVal | 0, true);
    }
    chunks.push(buf);
  };

  const pushEndElem = (tagName: string) => {
    const tagIdx = intern(tagName);
    const buf = new Uint8Array(24);
    const dv = new DataView(buf.buffer);
    dv.setUint16(0, 0x0103, true);
    dv.setUint16(2, 16, true);
    dv.setUint32(4, 24, true);
    dv.setUint32(8, lineNo++, true);
    dv.setInt32(12, -1, true);
    dv.setInt32(16, -1, true);
    dv.setInt32(20, tagIdx, true);
    chunks.push(buf);
  };

  pushNsChunk(0x0100);
  pushStartElem('manifest', [
    { ns: ANDROID_NS, name: 'versionCode', valueType: 0x10, intValue: versionCode },
    { ns: ANDROID_NS, name: 'versionName', valueType: 0x03, rawValue: versionName, intValue: 0 },
    { ns: ANDROID_NS, name: 'compileSdkVersion', valueType: 0x10, intValue: 35 },
    { ns: ANDROID_NS, name: 'compileSdkVersionCodename', valueType: 0x03, rawValue: '15', intValue: 0 },
    { ns: null, name: 'package', valueType: 0x03, rawValue: pkg, intValue: 0 },
  ]);

  pushStartElem('uses-sdk', [
    { ns: ANDROID_NS, name: 'minSdkVersion', valueType: 0x10, intValue: minSdk },
    { ns: ANDROID_NS, name: 'targetSdkVersion', valueType: 0x10, intValue: targetSdk },
  ]);
  pushEndElem('uses-sdk');

  for (const perm of permissions) {
    pushStartElem('uses-permission', [
      { ns: ANDROID_NS, name: 'name', valueType: 0x03, rawValue: perm, intValue: 0 },
    ]);
    pushEndElem('uses-permission');
  }

  pushStartElem('application', [
    { ns: ANDROID_NS, name: 'theme', valueType: 0x01, intValue: 0x01030006 },
    { ns: ANDROID_NS, name: 'label', valueType: 0x01, intValue: 0x7f020000 },
    { ns: ANDROID_NS, name: 'icon', valueType: 0x01, intValue: 0x7f010000 },
    { ns: ANDROID_NS, name: 'roundIcon', valueType: 0x01, intValue: 0x7f010001 },
    { ns: ANDROID_NS, name: 'allowBackup', valueType: 0x12, intValue: 0xffffffff | 0 },
    { ns: ANDROID_NS, name: 'hardwareAccelerated', valueType: 0x12, intValue: 0xffffffff | 0 },
    { ns: ANDROID_NS, name: 'supportsRtl', valueType: 0x12, intValue: 0xffffffff | 0 },
    { ns: ANDROID_NS, name: 'usesCleartextTraffic', valueType: 0x12, intValue: allowCleartext | 0 },
  ]);

  pushStartElem('activity', [
    { ns: ANDROID_NS, name: 'theme', valueType: 0x01, intValue: 0x01030006 },
    { ns: ANDROID_NS, name: 'name', valueType: 0x03, rawValue: `${pkg}.MainActivity`, intValue: 0 },
    { ns: ANDROID_NS, name: 'exported', valueType: 0x12, intValue: 0xffffffff | 0 },
    { ns: ANDROID_NS, name: 'screenOrientation', valueType: 0x10, intValue: orientationInt },
    { ns: ANDROID_NS, name: 'configChanges', valueType: 0x11, intValue: 0x04a0 },
  ]);

  pushStartElem('intent-filter', []);
  pushStartElem('action', [
    { ns: ANDROID_NS, name: 'name', valueType: 0x03, rawValue: 'android.intent.action.MAIN', intValue: 0 },
  ]);
  pushEndElem('action');
  pushStartElem('category', [
    { ns: ANDROID_NS, name: 'name', valueType: 0x03, rawValue: 'android.intent.category.LAUNCHER', intValue: 0 },
  ]);
  pushEndElem('category');
  pushEndElem('intent-filter');

  pushEndElem('activity');
  pushEndElem('application');
  pushEndElem('manifest');
  pushNsChunk(0x0101);

  const stringPoolChunk = encodeStringPoolUtf16(strings);
  const resMapSize = 8 + RESOURCE_ATTRS.length * 4;
  const resMapChunk = new Uint8Array(resMapSize);
  const rmDv = new DataView(resMapChunk.buffer);
  rmDv.setUint16(0, 0x0180, true);
  rmDv.setUint16(2, 8, true);
  rmDv.setUint32(4, resMapSize, true);
  RESOURCE_ATTRS.forEach(([, resId], i) => {
    rmDv.setUint32(8 + i * 4, resId >>> 0, true);
  });

  const body = concatBytes(stringPoolChunk, resMapChunk, ...chunks);
  const totalSize = 8 + body.length;
  const fileHeader = new Uint8Array(8);
  const fhDv = new DataView(fileHeader.buffer);
  fhDv.setUint16(0, 0x0003, true);
  fhDv.setUint16(2, 8, true);
  fhDv.setUint32(4, totalSize, true);
  return concatBytes(fileHeader, body);
}

// ---------------------------------------------------------------------------
// Binary resources.arsc Encoder
// ---------------------------------------------------------------------------
function encodeResourcesArsc(packageName: string, appName: string): Uint8Array {
  const pkg = sanitizePackageName(packageName);
  const iconPath = 'res/mipmap-xxxhdpi-v4/ic_launcher.png';
  const roundIconPath = 'res/mipmap-xxxhdpi-v4/ic_launcher_round.png';
  const safeAppName = appName || 'Web2App';

  const globalPool = encodeStringPoolUtf16([iconPath, roundIconPath, safeAppName]);
  const typeStrings = encodeStringPoolUtf16(['mipmap', 'string']);
  const keyStrings = encodeStringPoolUtf16(['ic_launcher', 'ic_launcher_round', 'app_name']);

  const buildTypeChunks = (
    typeId: number,
    entries: Array<{ keyIdx: number; globalStringIdx: number }>
  ): Uint8Array => {
    const entryCount = entries.length;
    const specSize = 16 + entryCount * 4;
    const spec = new Uint8Array(specSize);
    const sDv = new DataView(spec.buffer);
    sDv.setUint16(0, 0x0202, true);
    sDv.setUint16(2, 16, true);
    sDv.setUint32(4, specSize, true);
    spec[8] = typeId;
    spec[9] = 0;
    sDv.setUint16(10, 0, true);
    sDv.setUint32(12, entryCount, true);

    const configSize = 64;
    const typeHeaderSize = 20 + configSize; // 84
    const offsetsSize = entryCount * 4;
    const entriesStart = typeHeaderSize + offsetsSize;
    const entrySize = 16;
    const typeTotalSize = entriesStart + entryCount * entrySize;

    const t = new Uint8Array(typeTotalSize);
    const tDv = new DataView(t.buffer);
    tDv.setUint16(0, 0x0201, true);
    tDv.setUint16(2, typeHeaderSize, true);
    tDv.setUint32(4, typeTotalSize, true);
    t[8] = typeId;
    t[9] = 0;
    tDv.setUint16(10, 0, true);
    tDv.setUint32(12, entryCount, true);
    tDv.setUint32(16, entriesStart, true);
    tDv.setUint32(20, configSize, true);

    entries.forEach((entry, i) => {
      const relOff = i * entrySize;
      tDv.setUint32(typeHeaderSize + i * 4, relOff, true);
      const off = entriesStart + relOff;
      tDv.setUint16(off, 8, true);
      tDv.setUint16(off + 2, 0, true);
      tDv.setUint32(off + 4, entry.keyIdx, true);
      tDv.setUint16(off + 8, 8, true);
      t[off + 10] = 0;
      t[off + 11] = 0x03;
      tDv.setUint32(off + 12, entry.globalStringIdx, true);
    });

    return concatBytes(spec, t);
  };

  const mipmapTypeChunks = buildTypeChunks(1, [
    { keyIdx: 0, globalStringIdx: 0 },
    { keyIdx: 1, globalStringIdx: 1 },
  ]);
  const stringTypeChunks = buildTypeChunks(2, [{ keyIdx: 2, globalStringIdx: 2 }]);

  const pkgHeaderSize = 288;
  const typeStringsOffset = pkgHeaderSize;
  const keyStringsOffset = pkgHeaderSize + typeStrings.length;
  const pkgBody = concatBytes(typeStrings, keyStrings, mipmapTypeChunks, stringTypeChunks);
  const pkgTotalSize = pkgHeaderSize + pkgBody.length;

  const pkgHeader = new Uint8Array(pkgHeaderSize);
  const pDv = new DataView(pkgHeader.buffer);
  pDv.setUint16(0, 0x0200, true);
  pDv.setUint16(2, pkgHeaderSize, true);
  pDv.setUint32(4, pkgTotalSize, true);
  pDv.setUint32(8, 0x7f, true);
  pkgHeader.set(utf16LeBytes(pkg.slice(0, 127)), 12);
  pDv.setUint32(268, typeStringsOffset, true);
  pDv.setUint32(272, 2, true);
  pDv.setUint32(276, keyStringsOffset, true);
  pDv.setUint32(280, 3, true);
  pDv.setUint32(284, 0, true);

  const pkgChunk = concatBytes(pkgHeader, pkgBody);
  const tableHeaderSize = 12;
  const tableTotalSize = tableHeaderSize + globalPool.length + pkgChunk.length;
  const tableHeader = new Uint8Array(tableHeaderSize);
  const thDv = new DataView(tableHeader.buffer);
  thDv.setUint16(0, 0x0002, true);
  thDv.setUint16(2, tableHeaderSize, true);
  thDv.setUint32(4, tableTotalSize, true);
  thDv.setUint32(8, 1, true);

  return concatBytes(tableHeader, globalPool, pkgChunk);
}

// ---------------------------------------------------------------------------
// Dalvik Executable (classes.dex 035) Assembler
// ---------------------------------------------------------------------------
function encodeUleb128(value: number): Uint8Array {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return new Uint8Array(bytes);
}

function encodeMutf8StringItem(str: string): Uint8Array {
  const utf8 = utf8Bytes(str);
  return concatBytes(encodeUleb128(str.length), utf8, new Uint8Array([0x00]));
}

async function encodeClassesDex(packageName: string, websiteUrl: string): Promise<Uint8Array> {
  const pkg = sanitizePackageName(packageName);
  const pkgSlash = pkg.replace(/\./g, '/');
  const mainClassDesc = `L${pkgSlash}/MainActivity;`;
  const targetUrl = /^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl || 'web2app.site'}`;

  const rawStrings = [
    '<init>',
    'I',
    'Landroid/app/Activity;',
    'Landroid/content/Context;',
    'Landroid/os/Bundle;',
    'Landroid/view/View;',
    'Landroid/webkit/WebSettings;',
    'Landroid/webkit/WebView;',
    'Landroid/webkit/WebViewClient;',
    'Ljava/lang/String;',
    mainClassDesc,
    'V',
    'VI',
    'VL',
    'VZ',
    'Z',
    'canGoBack',
    'getSettings',
    'goBack',
    'loadUrl',
    'onBackPressed',
    'onCreate',
    'setBuiltInZoomControls',
    'setContentView',
    'setDisplayZoomControls',
    'setDomStorageEnabled',
    'setFitsSystemWindows',
    'setJavaScriptEnabled',
    'setLoadWithOverviewMode',
    'setScrollBarStyle',
    'setSupportZoom',
    'setTextZoom',
    'setUseWideViewPort',
    'setWebViewClient',
    'webView',
    'L',
    targetUrl,
  ];

  const uniqueStrings = Array.from(new Set(rawStrings)).sort((a, b) =>
    compareBytes(utf8Bytes(a), utf8Bytes(b))
  );
  const strIdx = (s: string) => {
    const i = uniqueStrings.indexOf(s);
    if (i < 0) throw new Error(`Missing DEX string: ${s}`);
    return i;
  };

  const rawTypes = [
    'I',
    'Landroid/app/Activity;',
    'Landroid/content/Context;',
    'Landroid/os/Bundle;',
    'Landroid/view/View;',
    'Landroid/webkit/WebSettings;',
    'Landroid/webkit/WebView;',
    'Landroid/webkit/WebViewClient;',
    'Ljava/lang/String;',
    mainClassDesc,
    'V',
    'Z',
  ];
  const uniqueTypes = Array.from(new Set(rawTypes)).sort((a, b) => strIdx(a) - strIdx(b));
  const typeIdx = (t: string) => {
    const i = uniqueTypes.indexOf(t);
    if (i < 0) throw new Error(`Missing DEX type: ${t}`);
    return i;
  };

  interface ProtoDef {
    shorty: string;
    ret: string;
    params: string[];
  }
  const protoDefs: ProtoDef[] = [
    { shorty: 'V', ret: 'V', params: [] },
    { shorty: 'Z', ret: 'Z', params: [] },
    { shorty: 'VI', ret: 'V', params: ['I'] },
    { shorty: 'VL', ret: 'V', params: ['Landroid/content/Context;'] },
    { shorty: 'VL', ret: 'V', params: ['Landroid/os/Bundle;'] },
    { shorty: 'VL', ret: 'V', params: ['Landroid/view/View;'] },
    { shorty: 'VL', ret: 'V', params: ['Landroid/webkit/WebViewClient;'] },
    { shorty: 'VL', ret: 'V', params: ['Ljava/lang/String;'] },
    { shorty: 'VZ', ret: 'V', params: ['Z'] },
    { shorty: 'L', ret: 'Landroid/webkit/WebSettings;', params: [] },
  ];

  protoDefs.sort((a, b) => {
    const ra = typeIdx(a.ret);
    const rb = typeIdx(b.ret);
    if (ra !== rb) return ra - rb;
    const minLen = Math.min(a.params.length, b.params.length);
    for (let i = 0; i < minLen; i++) {
      const pa = typeIdx(a.params[i]);
      const pb = typeIdx(b.params[i]);
      if (pa !== pb) return pa - pb;
    }
    return a.params.length - b.params.length;
  });

  const protoIdx = (ret: string, params: string[]) => {
    const i = protoDefs.findIndex(
      (p) => p.ret === ret && p.params.length === params.length && p.params.every((v, idx) => v === params[idx])
    );
    if (i < 0) throw new Error(`Missing DEX proto: ${ret}`);
    return i;
  };

  const fieldDefs = [{ cls: mainClassDesc, type: 'Landroid/webkit/WebView;', name: 'webView' }];
  const fieldIdx = 0;

  interface MethodDef {
    cls: string;
    name: string;
    ret: string;
    params: string[];
  }
  const methodDefs: MethodDef[] = [
    { cls: 'Landroid/app/Activity;', name: '<init>', ret: 'V', params: [] },
    { cls: 'Landroid/app/Activity;', name: 'onCreate', ret: 'V', params: ['Landroid/os/Bundle;'] },
    { cls: 'Landroid/app/Activity;', name: 'onBackPressed', ret: 'V', params: [] },
    { cls: 'Landroid/app/Activity;', name: 'setContentView', ret: 'V', params: ['Landroid/view/View;'] },
    { cls: 'Landroid/view/View;', name: 'setFitsSystemWindows', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/view/View;', name: 'setScrollBarStyle', ret: 'V', params: ['I'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setBuiltInZoomControls', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setDisplayZoomControls', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setDomStorageEnabled', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setJavaScriptEnabled', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setLoadWithOverviewMode', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setSupportZoom', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setTextZoom', ret: 'V', params: ['I'] },
    { cls: 'Landroid/webkit/WebSettings;', name: 'setUseWideViewPort', ret: 'V', params: ['Z'] },
    { cls: 'Landroid/webkit/WebView;', name: '<init>', ret: 'V', params: ['Landroid/content/Context;'] },
    { cls: 'Landroid/webkit/WebView;', name: 'canGoBack', ret: 'Z', params: [] },
    { cls: 'Landroid/webkit/WebView;', name: 'getSettings', ret: 'Landroid/webkit/WebSettings;', params: [] },
    { cls: 'Landroid/webkit/WebView;', name: 'goBack', ret: 'V', params: [] },
    { cls: 'Landroid/webkit/WebView;', name: 'loadUrl', ret: 'V', params: ['Ljava/lang/String;'] },
    { cls: 'Landroid/webkit/WebView;', name: 'setWebViewClient', ret: 'V', params: ['Landroid/webkit/WebViewClient;'] },
    { cls: 'Landroid/webkit/WebViewClient;', name: '<init>', ret: 'V', params: [] },
    { cls: mainClassDesc, name: '<init>', ret: 'V', params: [] },
    { cls: mainClassDesc, name: 'onBackPressed', ret: 'V', params: [] },
    { cls: mainClassDesc, name: 'onCreate', ret: 'V', params: ['Landroid/os/Bundle;'] },
  ];

  methodDefs.sort((a, b) => {
    const ca = typeIdx(a.cls);
    const cb = typeIdx(b.cls);
    if (ca !== cb) return ca - cb;
    const na = strIdx(a.name);
    const nb = strIdx(b.name);
    if (na !== nb) return na - nb;
    return protoIdx(a.ret, a.params) - protoIdx(b.ret, b.params);
  });

  const mIdx = (cls: string, name: string, ret: string, params: string[]) => {
    const i = methodDefs.findIndex(
      (m) =>
        m.cls === cls &&
        m.name === name &&
        m.ret === ret &&
        m.params.length === params.length &&
        m.params.every((p, idx) => p === params[idx])
    );
    if (i < 0) throw new Error(`Missing DEX method: ${cls}.${name}`);
    return i;
  };

  const encodeCodeItem = (registersSize: number, insSize: number, outsSize: number, codeUnits: number[]): Uint8Array => {
    const hdr = new Uint8Array(16);
    const dv = new DataView(hdr.buffer);
    dv.setUint16(0, registersSize, true);
    dv.setUint16(2, insSize, true);
    dv.setUint16(4, outsSize, true);
    dv.setUint16(6, 0, true);
    dv.setUint32(8, 0, true);
    dv.setUint32(12, codeUnits.length, true);

    const insns = new Uint8Array(codeUnits.length * 2);
    const iDv = new DataView(insns.buffer);
    for (let i = 0; i < codeUnits.length; i++) {
      iDv.setUint16(i * 2, codeUnits[i] & 0xffff, true);
    }
    let out = concatBytes(hdr, insns);
    const pad = (4 - (out.length % 4)) % 4;
    if (pad > 0) out = concatBytes(out, new Uint8Array(pad));
    return out;
  };

  const mActInit = mIdx('Landroid/app/Activity;', '<init>', 'V', []);
  const mActOnCreate = mIdx('Landroid/app/Activity;', 'onCreate', 'V', ['Landroid/os/Bundle;']);
  const mActOnBack = mIdx('Landroid/app/Activity;', 'onBackPressed', 'V', []);
  const mActSetContent = mIdx('Landroid/app/Activity;', 'setContentView', 'V', ['Landroid/view/View;']);
  const mViewFitsSysWin = mIdx('Landroid/view/View;', 'setFitsSystemWindows', 'V', ['Z']);
  const mViewScrollBarStyle = mIdx('Landroid/view/View;', 'setScrollBarStyle', 'V', ['I']);
  const mWsBuiltInZoom = mIdx('Landroid/webkit/WebSettings;', 'setBuiltInZoomControls', 'V', ['Z']);
  const mWsDisplayZoom = mIdx('Landroid/webkit/WebSettings;', 'setDisplayZoomControls', 'V', ['Z']);
  const mWsDom = mIdx('Landroid/webkit/WebSettings;', 'setDomStorageEnabled', 'V', ['Z']);
  const mWsJs = mIdx('Landroid/webkit/WebSettings;', 'setJavaScriptEnabled', 'V', ['Z']);
  const mWsOverview = mIdx('Landroid/webkit/WebSettings;', 'setLoadWithOverviewMode', 'V', ['Z']);
  const mWsSupportZoom = mIdx('Landroid/webkit/WebSettings;', 'setSupportZoom', 'V', ['Z']);
  const mWsTextZoom = mIdx('Landroid/webkit/WebSettings;', 'setTextZoom', 'V', ['I']);
  const mWsWide = mIdx('Landroid/webkit/WebSettings;', 'setUseWideViewPort', 'V', ['Z']);
  const mWvInit = mIdx('Landroid/webkit/WebView;', '<init>', 'V', ['Landroid/content/Context;']);
  const mWvGetSettings = mIdx('Landroid/webkit/WebView;', 'getSettings', 'Landroid/webkit/WebSettings;', []);
  const mWvSetClient = mIdx('Landroid/webkit/WebView;', 'setWebViewClient', 'V', ['Landroid/webkit/WebViewClient;']);
  const mWvLoadUrl = mIdx('Landroid/webkit/WebView;', 'loadUrl', 'V', ['Ljava/lang/String;']);
  const mWvCanGoBack = mIdx('Landroid/webkit/WebView;', 'canGoBack', 'Z', []);
  const mWvGoBack = mIdx('Landroid/webkit/WebView;', 'goBack', 'V', []);
  const mWvcInit = mIdx('Landroid/webkit/WebViewClient;', '<init>', 'V', []);

  const tWebView = typeIdx('Landroid/webkit/WebView;');
  const tWebViewClient = typeIdx('Landroid/webkit/WebViewClient;');
  const sTargetUrl = strIdx(targetUrl);

  const codeInit = encodeCodeItem(1, 1, 1, [0x1070, mActInit, 0x0000, 0x000e]);
  const codeOnCreate = encodeCodeItem(5, 2, 2, [
    0x206f, mActOnCreate, 0x0043,
    0x0022, tWebView,
    0x2070, mWvInit, 0x0030,
    0x305b, fieldIdx,
    0x1212, // const/4 v2, 1
    0x206e, mViewFitsSysWin, 0x0020, // webView.setFitsSystemWindows(true)
    0x0212, // const/4 v2, 0
    0x206e, mViewScrollBarStyle, 0x0020, // webView.setScrollBarStyle(0)
    0x106e, mWvGetSettings, 0x0000,
    0x010c, // move-result-object v1 (WebSettings)
    0x1212, // const/4 v2, 1
    0x206e, mWsJs, 0x0021, // setJavaScriptEnabled(true)
    0x206e, mWsDom, 0x0021, // setDomStorageEnabled(true)
    0x206e, mWsWide, 0x0021, // setUseWideViewPort(true)
    0x206e, mWsOverview, 0x0021, // setLoadWithOverviewMode(true)
    0x0212, // const/4 v2, 0
    0x206e, mWsSupportZoom, 0x0021, // setSupportZoom(false)
    0x206e, mWsBuiltInZoom, 0x0021, // setBuiltInZoomControls(false)
    0x206e, mWsDisplayZoom, 0x0021, // setDisplayZoomControls(false)
    0x0213, 0x0064, // const/16 v2, 100
    0x206e, mWsTextZoom, 0x0021, // setTextZoom(100)
    0x0222, tWebViewClient,
    0x1070, mWvcInit, 0x0002,
    0x206e, mWvSetClient, 0x0020,
    0x021a, sTargetUrl,
    0x206e, mWvLoadUrl, 0x0020,
    0x206e, mActSetContent, 0x0003,
    0x000e,
  ]);
  const codeOnBackPressed = encodeCodeItem(3, 1, 1, [
    0x2054, fieldIdx,
    0x0038, 0x000c,
    0x106e, mWvCanGoBack, 0x0000,
    0x010a,
    0x0138, 0x0006,
    0x106e, mWvGoBack, 0x0000,
    0x000e,
    0x106f, mActOnBack, 0x0002,
    0x000e,
  ]);

  const headerSize = 112;
  const stringIdsOffset = headerSize;
  const typeIdsOffset = stringIdsOffset + uniqueStrings.length * 4;
  const protoIdsOffset = typeIdsOffset + uniqueTypes.length * 4;
  const fieldIdsOffset = protoIdsOffset + protoDefs.length * 12;
  const methodIdsOffset = fieldIdsOffset + fieldDefs.length * 8;
  const classDefsOffset = methodIdsOffset + methodDefs.length * 8;
  const dataOffset = classDefsOffset + 32;

  let dataCursor = dataOffset;
  const dataChunks: Uint8Array[] = [];
  const appendData = (buf: Uint8Array, align4 = false): number => {
    if (align4) {
      const pad = (4 - (dataCursor % 4)) % 4;
      if (pad > 0) {
        dataChunks.push(new Uint8Array(pad));
        dataCursor += pad;
      }
    }
    const off = dataCursor;
    dataChunks.push(buf);
    dataCursor += buf.length;
    return off;
  };

  const protoParamOffsets = protoDefs.map((p) => {
    if (p.params.length === 0) return 0;
    const tl = new Uint8Array(4 + p.params.length * 2);
    const tlDv = new DataView(tl.buffer);
    tlDv.setUint32(0, p.params.length, true);
    p.params.forEach((pt, idx) => tlDv.setUint16(4 + idx * 2, typeIdx(pt), true));
    return appendData(tl, true);
  });

  const codeInitOffset = appendData(codeInit, true);
  const codeOnBackOffset = appendData(codeOnBackPressed, true);
  const codeOnCreateOffset = appendData(codeOnCreate, true);

  const stringDataOffsets = uniqueStrings.map((s) => appendData(encodeMutf8StringItem(s), false));

  const ownMethods = [
    { idx: mIdx(mainClassDesc, '<init>', 'V', []), flags: 0x10001, codeOff: codeInitOffset },
    { idx: mIdx(mainClassDesc, 'onBackPressed', 'V', []), flags: 0x0001, codeOff: codeOnBackOffset },
    { idx: mIdx(mainClassDesc, 'onCreate', 'V', ['Landroid/os/Bundle;']), flags: 0x0001, codeOff: codeOnCreateOffset },
  ];
  const directMethods = ownMethods.filter((m) => m.codeOff === codeInitOffset);
  const virtualMethods = ownMethods.filter((m) => m.codeOff !== codeInitOffset).sort((a, b) => a.idx - b.idx);

  const classDataParts: Uint8Array[] = [
    encodeUleb128(0),
    encodeUleb128(1),
    encodeUleb128(directMethods.length),
    encodeUleb128(virtualMethods.length),
    encodeUleb128(fieldIdx),
    encodeUleb128(0x0002),
  ];
  let prevM = 0;
  for (const m of directMethods) {
    classDataParts.push(encodeUleb128(m.idx - prevM), encodeUleb128(m.flags), encodeUleb128(m.codeOff));
    prevM = m.idx;
  }
  prevM = 0;
  for (const m of virtualMethods) {
    classDataParts.push(encodeUleb128(m.idx - prevM), encodeUleb128(m.flags), encodeUleb128(m.codeOff));
    prevM = m.idx;
  }
  const classDataOffset = appendData(concatBytes(...classDataParts), false);

  const mapEntries: Array<[number, number, number]> = [
    [0x0000, 1, 0],
    [0x0001, uniqueStrings.length, stringIdsOffset],
    [0x0002, uniqueTypes.length, typeIdsOffset],
    [0x0003, protoDefs.length, protoIdsOffset],
    [0x0004, fieldDefs.length, fieldIdsOffset],
    [0x0005, methodDefs.length, methodIdsOffset],
    [0x0006, 1, classDefsOffset],
    [0x1001, protoParamOffsets.filter((o) => o > 0).length, protoParamOffsets.find((o) => o > 0) || 0],
    [0x2001, 3, codeInitOffset],
    [0x2002, uniqueStrings.length, stringDataOffsets[0]],
    [0x2000, 1, classDataOffset],
  ];
  const mapOffset = dataCursor + ((4 - (dataCursor % 4)) % 4);
  mapEntries.push([0x1000, 1, mapOffset]);

  const mapBuf = new Uint8Array(4 + mapEntries.length * 12);
  const mapDv = new DataView(mapBuf.buffer);
  mapDv.setUint32(0, mapEntries.length, true);
  mapEntries.forEach(([type, size, off], i) => {
    const p = 4 + i * 12;
    mapDv.setUint16(p, type, true);
    mapDv.setUint16(p + 2, 0, true);
    mapDv.setUint32(p + 4, size, true);
    mapDv.setUint32(p + 8, off, true);
  });
  appendData(mapBuf, true);

  const fileSize = dataCursor;
  const dex = new Uint8Array(fileSize);
  const dDv = new DataView(dex.buffer);

  stringDataOffsets.forEach((off, i) => dDv.setUint32(stringIdsOffset + i * 4, off, true));
  uniqueTypes.forEach((t, i) => dDv.setUint32(typeIdsOffset + i * 4, strIdx(t), true));
  protoDefs.forEach((p, i) => {
    const off = protoIdsOffset + i * 12;
    dDv.setUint32(off, strIdx(p.shorty), true);
    dDv.setUint32(off + 4, typeIdx(p.ret), true);
    dDv.setUint32(off + 8, protoParamOffsets[i], true);
  });
  fieldDefs.forEach((f, i) => {
    const off = fieldIdsOffset + i * 8;
    dDv.setUint16(off, typeIdx(f.cls), true);
    dDv.setUint16(off + 2, typeIdx(f.type), true);
    dDv.setUint32(off + 4, strIdx(f.name), true);
  });
  methodDefs.forEach((m, i) => {
    const off = methodIdsOffset + i * 8;
    dDv.setUint16(off, typeIdx(m.cls), true);
    dDv.setUint16(off + 2, protoIdx(m.ret, m.params), true);
    dDv.setUint32(off + 4, strIdx(m.name), true);
  });

  dDv.setUint32(classDefsOffset, typeIdx(mainClassDesc), true);
  dDv.setUint32(classDefsOffset + 4, 0x0001, true);
  dDv.setUint32(classDefsOffset + 8, typeIdx('Landroid/app/Activity;'), true);
  dDv.setUint32(classDefsOffset + 12, 0, true);
  dDv.setUint32(classDefsOffset + 16, 0xffffffff, true);
  dDv.setUint32(classDefsOffset + 20, 0, true);
  dDv.setUint32(classDefsOffset + 24, classDataOffset, true);
  dDv.setUint32(classDefsOffset + 28, 0, true);

  dex.set(concatBytes(...dataChunks), dataOffset);

  dex.set(asciiBytes('dex\n035\0'), 0);
  dDv.setUint32(32, fileSize, true);
  dDv.setUint32(36, 112, true);
  dDv.setUint32(40, 0x12345678, true);
  dDv.setUint32(44, 0, true);
  dDv.setUint32(48, 0, true);
  dDv.setUint32(52, mapOffset, true);
  dDv.setUint32(56, uniqueStrings.length, true);
  dDv.setUint32(60, stringIdsOffset, true);
  dDv.setUint32(64, uniqueTypes.length, true);
  dDv.setUint32(68, typeIdsOffset, true);
  dDv.setUint32(72, protoDefs.length, true);
  dDv.setUint32(76, protoIdsOffset, true);
  dDv.setUint32(80, fieldDefs.length, true);
  dDv.setUint32(84, fieldIdsOffset, true);
  dDv.setUint32(88, methodDefs.length, true);
  dDv.setUint32(92, methodIdsOffset, true);
  dDv.setUint32(96, 1, true);
  dDv.setUint32(100, classDefsOffset, true);
  dDv.setUint32(104, fileSize - dataOffset, true);
  dDv.setUint32(108, dataOffset, true);

  const sha1Hash = await sha1(dex.subarray(32));
  dex.set(sha1Hash, 12);
  dDv.setUint32(8, adler32(dex.subarray(12)), true);
  return dex;
}

// ---------------------------------------------------------------------------
// 4-Byte Zipaligned ZIP + APK Signature Scheme v1, v2 & v3 Builder
// ---------------------------------------------------------------------------
interface ZipInputEntry {
  name: string;
  data: Uint8Array;
  store?: boolean;
  align?: number;
}

interface WrittenEntryRecord {
  nameBuf: Uint8Array;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  method: number;
  localHeaderOffset: number;
}

async function buildZipAlignedArchive(entries: ZipInputEntry[]): Promise<{
  section1Entries: Uint8Array;
  section3CentralDir: Uint8Array;
  entryCount: number;
}> {
  const localParts: Uint8Array[] = [];
  const records: WrittenEntryRecord[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = utf8Bytes(entry.name);
    const crc = crc32(entry.data);
    const useStore = entry.store === true;
    const { compressed, method } = useStore
      ? { compressed: entry.data, method: 0 }
      : await deflateRawIfSupported(entry.data);

    let extraField = new Uint8Array(0);
    if (useStore && entry.align && entry.align > 1) {
      const dataStart = offset + 30 + nameBuf.length;
      const mod = dataStart % entry.align;
      if (mod !== 0) {
        extraField = new Uint8Array(entry.align - mod);
      }
    }

    const localHeader = new Uint8Array(30 + nameBuf.length + extraField.length);
    const lDv = new DataView(localHeader.buffer);
    lDv.setUint32(0, 0x04034b50, true);
    lDv.setUint16(4, 20, true);
    lDv.setUint16(6, 0x0800, true);
    lDv.setUint16(8, method, true);
    lDv.setUint16(10, 0, true);
    lDv.setUint16(12, 0x5421, true);
    lDv.setUint32(14, crc, true);
    lDv.setUint32(18, compressed.length, true);
    lDv.setUint32(22, entry.data.length, true);
    lDv.setUint16(26, nameBuf.length, true);
    lDv.setUint16(28, extraField.length, true);
    localHeader.set(nameBuf, 30);
    if (extraField.length > 0) localHeader.set(extraField, 30 + nameBuf.length);

    records.push({
      nameBuf,
      crc32: crc,
      compressedSize: compressed.length,
      uncompressedSize: entry.data.length,
      method,
      localHeaderOffset: offset,
    });

    localParts.push(localHeader, compressed);
    offset += localHeader.length + compressed.length;
  }

  const cdParts: Uint8Array[] = [];
  for (const rec of records) {
    const cd = new Uint8Array(46 + rec.nameBuf.length);
    const cDv = new DataView(cd.buffer);
    cDv.setUint32(0, 0x02014b50, true);
    cDv.setUint16(4, 20, true);
    cDv.setUint16(6, 20, true);
    cDv.setUint16(8, 0x0800, true);
    cDv.setUint16(10, rec.method, true);
    cDv.setUint16(12, 0, true);
    cDv.setUint16(14, 0x5421, true);
    cDv.setUint32(16, rec.crc32, true);
    cDv.setUint32(20, rec.compressedSize, true);
    cDv.setUint32(24, rec.uncompressedSize, true);
    cDv.setUint16(28, rec.nameBuf.length, true);
    cDv.setUint16(30, 0, true);
    cDv.setUint16(32, 0, true);
    cDv.setUint16(34, 0, true);
    cDv.setUint16(36, 0, true);
    cDv.setUint32(38, 0, true);
    cDv.setUint32(42, rec.localHeaderOffset, true);
    cd.set(rec.nameBuf, 46);
    cdParts.push(cd);
  }

  return {
    section1Entries: concatBytes(...localParts),
    section3CentralDir: concatBytes(...cdParts),
    entryCount: records.length,
  };
}

function buildEocd(entryCount: number, cdSize: number, cdOffset: number): Uint8Array {
  const eocd = new Uint8Array(22);
  const dv = new DataView(eocd.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(4, 0, true);
  dv.setUint16(6, 0, true);
  dv.setUint16(8, entryCount, true);
  dv.setUint16(10, entryCount, true);
  dv.setUint32(12, cdSize, true);
  dv.setUint32(16, cdOffset, true);
  dv.setUint16(20, 0, true);
  return eocd;
}

function lpBytes(buf: Uint8Array): Uint8Array {
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, buf.length, true);
  return concatBytes(len, buf);
}

async function computeApkV2Digest(section1: Uint8Array, section3: Uint8Array, section4: Uint8Array): Promise<Uint8Array> {
  const chunkDigests: Uint8Array[] = [];
  const processSection = async (sec: Uint8Array) => {
    const CHUNK = 1048576;
    for (let pos = 0; pos < sec.length; pos += CHUNK) {
      const slice = sec.subarray(pos, Math.min(pos + CHUNK, sec.length));
      const prefix = new Uint8Array(5);
      prefix[0] = 0xa5;
      new DataView(prefix.buffer).setUint32(1, slice.length, true);
      chunkDigests.push(await sha256(concatBytes(prefix, slice)));
    }
  };
  await processSection(section1);
  await processSection(section3);
  await processSection(section4);

  const topPrefix = new Uint8Array(5);
  topPrefix[0] = 0x5a;
  new DataView(topPrefix.buffer).setUint32(1, chunkDigests.length, true);
  return sha256(concatBytes(topPrefix, ...chunkDigests));
}

async function buildApkSigningBlock(
  section1: Uint8Array,
  section3: Uint8Array,
  entryCount: number,
  creds: ClientSigningCredentials,
  minSdk: number
): Promise<Uint8Array> {
  const eocdBeforeSigning = buildEocd(entryCount, section3.length, section1.length);
  const contentDigest = await computeApkV2Digest(section1, section3, eocdBeforeSigning);

  const SIG_ALG_RSA_PKCS1_SHA256 = 0x0103;
  const sigAlgBuf = new Uint8Array(4);
  new DataView(sigAlgBuf.buffer).setUint32(0, SIG_ALG_RSA_PKCS1_SHA256, true);

  const digestEntry = lpBytes(concatBytes(sigAlgBuf, lpBytes(contentDigest)));
  const digestsSeq = lpBytes(digestEntry);
  const certsSeq = lpBytes(lpBytes(creds.certificateDer));

  // V2 Signer
  const v2SignedData = concatBytes(digestsSeq, certsSeq, lpBytes(new Uint8Array(0)));
  const v2Sig = await rsaSignSha256(creds.privateKey, v2SignedData);
  const v2SignaturesSeq = lpBytes(lpBytes(concatBytes(sigAlgBuf, lpBytes(v2Sig))));
  const v2Signer = concatBytes(lpBytes(v2SignedData), v2SignaturesSeq, lpBytes(creds.publicKeyDer));
  const v2BlockValue = lpBytes(lpBytes(v2Signer));

  // V3 Signer
  const sdkRange = new Uint8Array(8);
  const srDv = new DataView(sdkRange.buffer);
  srDv.setUint32(0, minSdk, true);
  srDv.setUint32(4, 0x7fffffff, true);
  const v3SignedData = concatBytes(digestsSeq, certsSeq, sdkRange, lpBytes(new Uint8Array(0)));
  const v3Sig = await rsaSignSha256(creds.privateKey, v3SignedData);
  const v3SignaturesSeq = lpBytes(lpBytes(concatBytes(sigAlgBuf, lpBytes(v3Sig))));
  const v3Signer = concatBytes(lpBytes(v3SignedData), sdkRange, v3SignaturesSeq, lpBytes(creds.publicKeyDer));
  const v3BlockValue = lpBytes(lpBytes(v3Signer));

  const buildPair = (id: number, val: Uint8Array): Uint8Array => {
    const pairLen = 4 + val.length;
    const hdr = new Uint8Array(12);
    const dv = new DataView(hdr.buffer);
    dv.setBigUint64(0, BigInt(pairLen), true);
    dv.setUint32(8, id >>> 0, true);
    return concatBytes(hdr, val);
  };

  const pairs = concatBytes(
    buildPair(0x7109871a, v2BlockValue),
    buildPair(0xf05368c0, v3BlockValue)
  );

  const rawTotal = 8 + pairs.length + 8 + 16;
  const rem = rawTotal % 4096;
  let paddingPair = new Uint8Array(0);
  if (rem !== 0) {
    let padPayloadLen = 4096 - rem - 12;
    if (padPayloadLen < 0) padPayloadLen += 4096;
    paddingPair = buildPair(0x42726577, new Uint8Array(padPayloadLen));
  }

  const allPairs = concatBytes(pairs, paddingPair);
  const sizeValue = BigInt(allPairs.length + 8 + 16);
  const sizeTop = new Uint8Array(8);
  new DataView(sizeTop.buffer).setBigUint64(0, sizeValue, true);
  const sizeBottom = new Uint8Array(8);
  new DataView(sizeBottom.buffer).setBigUint64(0, sizeValue, true);
  const magic = asciiBytes('APK Sig Block 42');

  return concatBytes(sizeTop, allPairs, sizeBottom, magic);
}

// ---------------------------------------------------------------------------
// Public API: Build Complete Signed APK Directly in Browser
// ---------------------------------------------------------------------------
export async function buildClientSignedAndroidApk(cfg: ClientApkBuildConfig): Promise<Uint8Array> {
  const pkg = sanitizePackageName(cfg.packageName);
  const minSdk = Math.max(21, Math.min(35, cfg.minSdk || 24));
  const creds = await getClientSigningCredentials();

  const manifestBin = encodeBinaryAndroidManifest({ ...cfg, packageName: pkg, minSdk });
  const resourcesBin = encodeResourcesArsc(pkg, cfg.appName);
  const classesDexBin = await encodeClassesDex(pkg, cfg.websiteUrl);
  const iconPngBin =
    cfg.iconPngBytes && cfg.iconPngBytes.length > 32
      ? cfg.iconPngBytes
      : await generateClientLauncherIconPng(cfg.splashBgColor || '#4F46E5', 192);
  const roundIconPngBin =
    cfg.iconRoundPngBytes && cfg.iconRoundPngBytes.length > 32
      ? cfg.iconRoundPngBytes
      : iconPngBin;

  const webConfigBin = utf8Bytes(
    JSON.stringify(
      {
        appName: cfg.appName,
        packageName: pkg,
        versionName: cfg.versionName,
        versionCode: cfg.versionCode,
        websiteUrl: cfg.websiteUrl,
        minSdk,
        targetSdk: cfg.targetSdk || 35,
        hasCustomIcon: Boolean(cfg.iconPngBytes && cfg.iconPngBytes.length > 32),
        signed: ['v1-JAR', 'v2-APK', 'v3-APK'],
        builtAt: new Date().toISOString(),
      },
      null,
      2
    )
  );

  const contentFiles: ZipInputEntry[] = [
    { name: 'AndroidManifest.xml', data: manifestBin, store: false },
    { name: 'assets/web2app.json', data: webConfigBin, store: false },
    { name: 'classes.dex', data: classesDexBin, store: false },
    { name: 'res/mipmap-xxxhdpi-v4/ic_launcher.png', data: iconPngBin, store: true, align: 4 },
    { name: 'res/mipmap-xxxhdpi-v4/ic_launcher_round.png', data: roundIconPngBin, store: true, align: 4 },
    { name: 'resources.arsc', data: resourcesBin, store: true, align: 4 },
  ];

  // v1 JAR Signing: META-INF/MANIFEST.MF + META-INF/CERT.SF + META-INF/CERT.RSA
  const manifestLines: string[] = [
    'Manifest-Version: 1.0',
    'Created-By: Web2App Studio APK Packager 2.0',
    '',
  ];
  const sfSectionEntries: string[] = [];

  for (const f of contentFiles) {
    const digestB64 = bytesToBase64(await sha256(f.data));
    const section = `Name: ${f.name}\r\nSHA-256-Digest: ${digestB64}\r\n\r\n`;
    manifestLines.push(`Name: ${f.name}`, `SHA-256-Digest: ${digestB64}`, '');
    const secDigestB64 = bytesToBase64(await sha256(utf8Bytes(section)));
    sfSectionEntries.push(`Name: ${f.name}\r\nSHA-256-Digest: ${secDigestB64}\r\n\r\n`);
  }

  const manifestMfBuf = utf8Bytes(manifestLines.join('\r\n'));
  const manifestWholeDigest = bytesToBase64(await sha256(manifestMfBuf));
  const mainAttributesBlock = `Signature-Version: 1.0\r\nCreated-By: Web2App Studio APK Signer\r\nSHA-256-Digest-Manifest: ${manifestWholeDigest}\r\nX-Android-APK-Signed: 2, 3\r\n\r\n`;
  const mainAttrDigest = bytesToBase64(await sha256(utf8Bytes(mainAttributesBlock)));

  const certSfStr =
    `Signature-Version: 1.0\r\n` +
    `Created-By: Web2App Studio APK Signer\r\n` +
    `SHA-256-Digest-Manifest-Main-Attributes: ${mainAttrDigest}\r\n` +
    `SHA-256-Digest-Manifest: ${manifestWholeDigest}\r\n` +
    `X-Android-APK-Signed: 2, 3\r\n\r\n` +
    sfSectionEntries.join('');
  const certSfBuf = utf8Bytes(certSfStr);
  const certRsaBuf = await buildPkcs7CertRsa(certSfBuf, creds);

  const allEntries: ZipInputEntry[] = [
    ...contentFiles,
    { name: 'META-INF/MANIFEST.MF', data: manifestMfBuf, store: false },
    { name: 'META-INF/CERT.SF', data: certSfBuf, store: false },
    { name: 'META-INF/CERT.RSA', data: certRsaBuf, store: false },
  ];

  const { section1Entries, section3CentralDir, entryCount } = await buildZipAlignedArchive(allEntries);
  const signingBlock = await buildApkSigningBlock(section1Entries, section3CentralDir, entryCount, creds, minSdk);
  const finalCdOffset = section1Entries.length + signingBlock.length;
  const finalEocd = buildEocd(entryCount, section3CentralDir.length, finalCdOffset);

  return concatBytes(section1Entries, signingBlock, section3CentralDir, finalEocd);
}
