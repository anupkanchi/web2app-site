import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

export interface ApkBuildConfig {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  websiteUrl: string;
  minSdk: number;
  targetSdk: number;
  orientation: 'portrait' | 'landscape' | 'auto' | string;
  splashBgColor?: string;
  iconUrl?: string;
  iconRoundUrl?: string;
  permissions?: {
    camera?: boolean;
    microphone?: boolean;
    location?: boolean;
    photos?: boolean;
    notifications?: boolean;
    storage?: boolean;
  };
}

// ---------------------------------------------------------------------------
// Persistent Signing Keystore (RSA-2048 + X.509 v3 Self-Signed Certificate)
// ---------------------------------------------------------------------------
interface SigningCredentials {
  privateKeyPem: string;
  publicKeyDer: Buffer;
  certificateDer: Buffer;
}

let cachedSigningCreds: SigningCredentials | null = null;

function derLength(len: number): Buffer {
  if (len < 0x80) {
    return Buffer.from([len]);
  }
  const bytes: number[] = [];
  let tmp = len;
  while (tmp > 0) {
    bytes.unshift(tmp & 0xff);
    tmp >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLength(content.length), content]);
}

function derSequence(...items: Buffer[]): Buffer {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items: Buffer[]): Buffer {
  return derTag(0x31, Buffer.concat(items));
}

function derOid(oidStr: string): Buffer {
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
  return derTag(0x06, Buffer.from(bytes));
}

function derInteger(buf: Buffer): Buffer {
  let b = buf;
  while (b.length > 1 && b[0] === 0x00 && (b[1] & 0x80) === 0) {
    b = b.subarray(1);
  }
  if (b[0] & 0x80) {
    b = Buffer.concat([Buffer.from([0x00]), b]);
  }
  return derTag(0x02, b);
}

function derIntValue(val: number): Buffer {
  if (val === 0) return derTag(0x02, Buffer.from([0x00]));
  const bytes: number[] = [];
  let tmp = val;
  while (tmp > 0) {
    bytes.unshift(tmp & 0xff);
    tmp >>= 8;
  }
  return derInteger(Buffer.from(bytes));
}

function derUtf8(str: string): Buffer {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derPrintable(str: string): Buffer {
  return derTag(0x13, Buffer.from(str, 'ascii'));
}

function derUtcTime(date: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yy = pad(date.getUTCFullYear() % 100);
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derTag(0x17, Buffer.from(`${yy}${mm}${dd}${hh}${mi}${ss}Z`, 'ascii'));
}

function derGeneralizedTime(date: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = String(date.getUTCFullYear());
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mi = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return derTag(0x18, Buffer.from(`${yyyy}${mm}${dd}${hh}${mi}${ss}Z`, 'ascii'));
}

function derBitString(buf: Buffer): Buffer {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOctetString(buf: Buffer): Buffer {
  return derTag(0x04, buf);
}

function derContext(num: number, content: Buffer, constructed = true): Buffer {
  return derTag((constructed ? 0xa0 : 0x80) | num, content);
}

function buildSelfSignedX509Cert(privateKeyPem: string, publicKeyDer: Buffer): Buffer {
  const sha256WithRsaAlgId = derSequence(derOid('1.2.840.113549.1.1.11'), derTag(0x05, Buffer.alloc(0)));

  const rdn = (oid: string, val: string) =>
    derSet(derSequence(derOid(oid), derUtf8(val)));

  const subjectName = derSequence(
    rdn('2.5.4.3', 'Web2App Studio Release'),
    rdn('2.5.4.10', 'Web2App Studio'),
    rdn('2.5.4.6', 'US')
  );

  const serialNumber = derInteger(crypto.randomBytes(16));
  const notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  const notAfter = new Date(Date.now() + 25 * 365 * 24 * 3600 * 1000);

  const validity = derSequence(
    notBefore.getUTCFullYear() >= 2050 ? derGeneralizedTime(notBefore) : derUtcTime(notBefore),
    notAfter.getUTCFullYear() >= 2050 ? derGeneralizedTime(notAfter) : derUtcTime(notAfter)
  );

  // TBS Certificate (v3 = 2)
  const tbsCertificate = derSequence(
    derContext(0, derIntValue(2)),
    serialNumber,
    sha256WithRsaAlgId,
    subjectName,
    validity,
    subjectName,
    publicKeyDer
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(tbsCertificate);
  const signature = signer.sign(privateKeyPem);

  return derSequence(tbsCertificate, sha256WithRsaAlgId, derBitString(signature));
}

function extractIssuerAndSerialFromCert(certDer: Buffer): { issuer: Buffer; serial: Buffer } {
  // Parse outer Certificate -> tbsCertificate -> version[0], serialNumber, sigAlg, issuer
  const readLen = (buf: Buffer, offset: number): { len: number; next: number } => {
    const first = buf[offset];
    if (first < 0x80) return { len: first, next: offset + 1 };
    const count = first & 0x7f;
    let len = 0;
    for (let i = 0; i < count; i++) {
      len = (len << 8) | buf[offset + 1 + i];
    }
    return { len, next: offset + 1 + count };
  };
  const readTlv = (buf: Buffer, offset: number) => {
    const tag = buf[offset];
    const { len, next } = readLen(buf, offset + 1);
    return { tag, start: offset, end: next + len, valueStart: next, valueEnd: next + len };
  };

  const outer = readTlv(certDer, 0);
  const tbs = readTlv(certDer, outer.valueStart);
  let cursor = tbs.valueStart;
  // Optional version [0]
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

function buildPkcs7CertRsa(certSfBytes: Buffer, creds: SigningCredentials): Buffer {
  const { issuer, serial } = extractIssuerAndSerialFromCert(creds.certificateDer);

  const sha256Oid = derSequence(derOid('2.16.840.1.101.3.4.2.1'), derTag(0x05, Buffer.alloc(0)));
  const rsaEncryptionOid = derSequence(derOid('1.2.840.113549.1.1.1'), derTag(0x05, Buffer.alloc(0)));
  const dataOid = derOid('1.2.840.113549.1.7.1');
  const signedDataOid = derOid('1.2.840.113549.1.7.2');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(certSfBytes);
  const signatureBytes = signer.sign(creds.privateKeyPem);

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
    derSequence(dataOid), // detached signature (empty content)
    derContext(0, creds.certificateDer),
    derSet(signerInfo)
  );

  return derSequence(signedDataOid, derContext(0, signedData));
}

export function getSigningCredentials(): SigningCredentials {
  if (cachedSigningCreds) return cachedSigningCreds;

  const keystorePath = path.join(process.cwd(), 'data', 'apk_signing_key.json');
  try {
    if (fs.existsSync(keystorePath)) {
      const parsed = JSON.parse(fs.readFileSync(keystorePath, 'utf-8'));
      if (parsed.privateKeyPem && parsed.publicKeyBase64 && parsed.certificateBase64) {
        cachedSigningCreds = {
          privateKeyPem: parsed.privateKeyPem,
          publicKeyDer: Buffer.from(parsed.publicKeyBase64, 'base64'),
          certificateDer: Buffer.from(parsed.certificateBase64, 'base64'),
        };
        return cachedSigningCreds;
      }
    }
  } catch {
    // Regenerate below if unreadable
  }

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const certificateDer = buildSelfSignedX509Cert(privateKey, publicKey);
  cachedSigningCreds = {
    privateKeyPem: privateKey,
    publicKeyDer: publicKey,
    certificateDer,
  };

  try {
    const dir = path.dirname(keystorePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      keystorePath,
      JSON.stringify(
        {
          privateKeyPem: privateKey,
          publicKeyBase64: publicKey.toString('base64'),
          certificateBase64: certificateDer.toString('base64'),
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch {
    // Non-fatal in read-only environments
  }

  return cachedSigningCreds;
}

// ---------------------------------------------------------------------------
// PNG App Icon Generator (192x192 RGBA PNG)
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

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(zlib.crc32(crcInput) >>> 0, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function generateLauncherIconPng(bgHex = '#4F46E5', size = 192): Buffer {
  const [r0, g0, b0] = hexToRgb(bgHex);
  const raw = Buffer.alloc(size * (1 + size * 4));
  const half = size / 2;
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Rounded square mask
      const dx = Math.max(Math.abs(x - half + 0.5) - (half - radius), 0);
      const dy = Math.max(Math.abs(y - half + 0.5) - (half - radius), 0);
      const inCorner = dx * dx + dy * dy <= radius * radius;
      if (!inCorner) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Subtle vertical gradient + crisp inner ring/globe badge
      const t = y / size;
      let r = Math.min(255, Math.round(r0 * (1 - 0.15 * t) + 30 * (1 - t)));
      let g = Math.min(255, Math.round(g0 * (1 - 0.15 * t) + 40 * (1 - t)));
      let b = Math.min(255, Math.round(b0 * (1 - 0.1 * t) + 25 * (1 - t)));

      const distCenter = Math.hypot(x - half + 0.5, y - half + 0.5);
      if (distCenter > size * 0.24 && distCenter < size * 0.29) {
        r = 255;
        g = 255;
        b = 255;
      } else if (distCenter <= size * 0.13) {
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

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function decodePngDataUrl(input?: string): Buffer | null {
  if (!input || typeof input !== 'string') return null;
  const match = input.match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  try {
    const buf = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
    if (buf.length < 32) return null;
    // Verify PNG magic signature & IHDR chunk
    const isPng =
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a &&
      buf.toString('ascii', 12, 16) === 'IHDR';
    return isPng ? buf : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// UTF-16LE String Pool Encoder (Used by both AXML & resources.arsc)
// ---------------------------------------------------------------------------
function encodeStringPoolUtf16(strings: string[]): Buffer {
  const stringBuffers = strings.map((s) => {
    const utf16 = Buffer.from(s, 'utf16le');
    const lenPrefix = Buffer.alloc(2);
    lenPrefix.writeUInt16LE(s.length, 0);
    return Buffer.concat([lenPrefix, utf16, Buffer.from([0x00, 0x00])]);
  });

  const offsets = Buffer.alloc(strings.length * 4);
  let curOffset = 0;
  for (let i = 0; i < stringBuffers.length; i++) {
    offsets.writeUInt32LE(curOffset, i * 4);
    curOffset += stringBuffers[i].length;
  }

  let dataBlock = Buffer.concat(stringBuffers);
  const pad = (4 - (dataBlock.length % 4)) % 4;
  if (pad > 0) {
    dataBlock = Buffer.concat([dataBlock, Buffer.alloc(pad)]);
  }

  const headerSize = 28;
  const stringsStart = headerSize + offsets.length;
  const totalSize = stringsStart + dataBlock.length;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0x0001, 0); // RES_STRING_POOL_TYPE
  header.writeUInt16LE(headerSize, 2);
  header.writeUInt32LE(totalSize, 4);
  header.writeUInt32LE(strings.length, 8);
  header.writeUInt32LE(0, 12); // styleCount
  header.writeUInt32LE(0, 16); // flags = 0 (UTF-16LE)
  header.writeUInt32LE(stringsStart, 20);
  header.writeUInt32LE(0, 24); // stylesStart

  return Buffer.concat([header, offsets, dataBlock]);
}

// ---------------------------------------------------------------------------
// Binary AndroidManifest.xml (AXML) Encoder
// ---------------------------------------------------------------------------
interface XmlAttr {
  ns: string | null;
  name: string;
  valueType: number; // 0x01=REF, 0x03=STRING, 0x10=INT_DEC, 0x11=INT_HEX, 0x12=BOOLEAN
  rawValue?: string;
  intValue: number;
}

const ANDROID_NS = 'http://schemas.android.com/apk/res/android';

// Resource-mapped attribute names (must sit at string pool indices 0..N-1)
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

export function encodeBinaryAndroidManifest(cfg: ApkBuildConfig): Buffer {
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

  // Build string pool starting with RESOURCE_ATTRS in exact order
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

  // Pre-intern namespace & core element/attribute strings
  const nsPrefixIdx = intern('android');
  const nsUriIdx = intern(ANDROID_NS);

  const chunks: Buffer[] = [];
  let lineNo = 1;

  const pushNsChunk = (type: number) => {
    const buf = Buffer.alloc(24);
    buf.writeUInt16LE(type, 0);
    buf.writeUInt16LE(16, 2);
    buf.writeUInt32LE(24, 4);
    buf.writeUInt32LE(lineNo++, 8);
    buf.writeInt32LE(-1, 12); // comment
    buf.writeInt32LE(nsPrefixIdx, 16);
    buf.writeInt32LE(nsUriIdx, 20);
    chunks.push(buf);
  };

  const pushStartElem = (tagName: string, attrs: XmlAttr[]) => {
    const tagIdx = intern(tagName);
    const preparedAttrs = attrs.map((a) => {
      const nsIdx = a.ns ? intern(a.ns) : -1;
      const nameIdx = intern(a.name);
      const rawIdx = a.valueType === 0x03 && a.rawValue !== undefined ? intern(a.rawValue) : -1;
      const dataVal = a.valueType === 0x03 ? rawIdx : a.intValue;
      return { nsIdx, nameIdx, rawIdx, valueType: a.valueType, dataVal };
    });

    // Sort attributes deterministically by (nsIdx, nameIdx)
    preparedAttrs.sort((a, b) => {
      if (a.nsIdx !== b.nsIdx) return a.nsIdx - b.nsIdx;
      return a.nameIdx - b.nameIdx;
    });

    const totalSize = 36 + preparedAttrs.length * 20;
    const buf = Buffer.alloc(totalSize);
    buf.writeUInt16LE(0x0102, 0); // RES_XML_START_ELEMENT_TYPE
    buf.writeUInt16LE(16, 2);
    buf.writeUInt32LE(totalSize, 4);
    buf.writeUInt32LE(lineNo++, 8);
    buf.writeInt32LE(-1, 12); // comment
    buf.writeInt32LE(-1, 16); // ns
    buf.writeInt32LE(tagIdx, 20); // name
    buf.writeUInt16LE(20, 24); // attributeStart
    buf.writeUInt16LE(20, 26); // attributeSize
    buf.writeUInt16LE(preparedAttrs.length, 28);
    buf.writeUInt16LE(0, 30); // idIndex
    buf.writeUInt16LE(0, 32); // classIndex
    buf.writeUInt16LE(0, 34); // styleIndex

    for (let i = 0; i < preparedAttrs.length; i++) {
      const a = preparedAttrs[i];
      const off = 36 + i * 20;
      buf.writeInt32LE(a.nsIdx, off);
      buf.writeInt32LE(a.nameIdx, off + 4);
      buf.writeInt32LE(a.rawIdx, off + 8);
      buf.writeUInt16LE(8, off + 12); // TypedValue.size
      buf[off + 14] = 0; // res0
      buf[off + 15] = a.valueType & 0xff;
      buf.writeInt32LE(a.dataVal | 0, off + 16);
    }
    chunks.push(buf);
  };

  const pushEndElem = (tagName: string) => {
    const tagIdx = intern(tagName);
    const buf = Buffer.alloc(24);
    buf.writeUInt16LE(0x0103, 0); // RES_XML_END_ELEMENT_TYPE
    buf.writeUInt16LE(16, 2);
    buf.writeUInt32LE(24, 4);
    buf.writeUInt32LE(lineNo++, 8);
    buf.writeInt32LE(-1, 12);
    buf.writeInt32LE(-1, 16);
    buf.writeInt32LE(tagIdx, 20);
    chunks.push(buf);
  };

  // Start XML Tree
  pushNsChunk(0x0100); // RES_XML_START_NAMESPACE_TYPE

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

  // <application android:theme="@android:style/Theme.NoTitleBar" android:label="@string/app_name" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round" ...>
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
  pushNsChunk(0x0101); // RES_XML_END_NAMESPACE_TYPE

  const stringPoolChunk = encodeStringPoolUtf16(strings);

  // Resource Map Chunk
  const resMapSize = 8 + RESOURCE_ATTRS.length * 4;
  const resMapChunk = Buffer.alloc(resMapSize);
  resMapChunk.writeUInt16LE(0x0180, 0); // RES_XML_RESOURCE_MAP_TYPE
  resMapChunk.writeUInt16LE(8, 2);
  resMapChunk.writeUInt32LE(resMapSize, 4);
  RESOURCE_ATTRS.forEach(([, resId], i) => {
    resMapChunk.writeUInt32LE(resId >>> 0, 8 + i * 4);
  });

  const body = Buffer.concat([stringPoolChunk, resMapChunk, ...chunks]);
  const totalSize = 8 + body.length;
  const fileHeader = Buffer.alloc(8);
  fileHeader.writeUInt16LE(0x0003, 0); // RES_XML_TYPE
  fileHeader.writeUInt16LE(8, 2);
  fileHeader.writeUInt32LE(totalSize, 4);

  return Buffer.concat([fileHeader, body]);
}

// ---------------------------------------------------------------------------
// Binary resources.arsc Encoder
// ---------------------------------------------------------------------------
export function encodeResourcesArsc(packageName: string, appName: string): Buffer {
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
  ): Buffer => {
    const entryCount = entries.length;
    // ResTable_typeSpec (0x0202)
    const specSize = 16 + entryCount * 4;
    const spec = Buffer.alloc(specSize);
    spec.writeUInt16LE(0x0202, 0);
    spec.writeUInt16LE(16, 2);
    spec.writeUInt32LE(specSize, 4);
    spec[8] = typeId;
    spec[9] = 0;
    spec.writeUInt16LE(0, 10);
    spec.writeUInt32LE(entryCount, 12);
    // flags remain 0

    // ResTable_type (0x0201) with 64-byte ResTable_config (default config matches all DPIs)
    const configSize = 64;
    const typeHeaderSize = 20 + configSize; // 84 bytes
    const offsetsSize = entryCount * 4;
    const entriesStart = typeHeaderSize + offsetsSize;
    const entrySize = 16; // ResTable_entry (8) + Res_value (8)
    const typeTotalSize = entriesStart + entryCount * entrySize;

    const t = Buffer.alloc(typeTotalSize);
    t.writeUInt16LE(0x0201, 0);
    t.writeUInt16LE(typeHeaderSize, 2);
    t.writeUInt32LE(typeTotalSize, 4);
    t[8] = typeId;
    t[9] = 0; // flags
    t.writeUInt16LE(0, 10); // res
    t.writeUInt32LE(entryCount, 12);
    t.writeUInt32LE(entriesStart, 16);
    t.writeUInt32LE(configSize, 20); // ResTable_config.size = 64

    entries.forEach((entry, i) => {
      const relOff = i * entrySize;
      t.writeUInt32LE(relOff, typeHeaderSize + i * 4);

      const off = entriesStart + relOff;
      t.writeUInt16LE(8, off); // entry.size
      t.writeUInt16LE(0, off + 2); // entry.flags
      t.writeUInt32LE(entry.keyIdx, off + 4); // entry.key
      t.writeUInt16LE(8, off + 8); // Res_value.size
      t[off + 10] = 0; // res0
      t[off + 11] = 0x03; // TYPE_STRING
      t.writeUInt32LE(entry.globalStringIdx, off + 12);
    });

    return Buffer.concat([spec, t]);
  };

  const mipmapTypeChunks = buildTypeChunks(1, [
    { keyIdx: 0, globalStringIdx: 0 }, // 0x7f010000 -> iconPath
    { keyIdx: 1, globalStringIdx: 1 }, // 0x7f010001 -> roundIconPath
  ]);
  const stringTypeChunks = buildTypeChunks(2, [
    { keyIdx: 2, globalStringIdx: 2 }, // 0x7f020000 -> safeAppName
  ]);

  const pkgHeaderSize = 288;
  const typeStringsOffset = pkgHeaderSize;
  const keyStringsOffset = pkgHeaderSize + typeStrings.length;
  const pkgBody = Buffer.concat([typeStrings, keyStrings, mipmapTypeChunks, stringTypeChunks]);
  const pkgTotalSize = pkgHeaderSize + pkgBody.length;

  const pkgHeader = Buffer.alloc(pkgHeaderSize);
  pkgHeader.writeUInt16LE(0x0200, 0); // RES_TABLE_PACKAGE_TYPE
  pkgHeader.writeUInt16LE(pkgHeaderSize, 2);
  pkgHeader.writeUInt32LE(pkgTotalSize, 4);
  pkgHeader.writeUInt32LE(0x7f, 8); // package id 0x7f

  const pkgUtf16 = Buffer.from(pkg.slice(0, 127), 'utf16le');
  pkgUtf16.copy(pkgHeader, 12);

  pkgHeader.writeUInt32LE(typeStringsOffset, 268);
  pkgHeader.writeUInt32LE(2, 272); // lastPublicType
  pkgHeader.writeUInt32LE(keyStringsOffset, 276);
  pkgHeader.writeUInt32LE(3, 280); // lastPublicKey
  pkgHeader.writeUInt32LE(0, 284); // typeIdOffset

  const pkgChunk = Buffer.concat([pkgHeader, pkgBody]);

  const tableHeaderSize = 12;
  const tableTotalSize = tableHeaderSize + globalPool.length + pkgChunk.length;
  const tableHeader = Buffer.alloc(tableHeaderSize);
  tableHeader.writeUInt16LE(0x0002, 0); // RES_TABLE_TYPE
  tableHeader.writeUInt16LE(tableHeaderSize, 2);
  tableHeader.writeUInt32LE(tableTotalSize, 4);
  tableHeader.writeUInt32LE(1, 8); // packageCount

  return Buffer.concat([tableHeader, globalPool, pkgChunk]);
}

// ---------------------------------------------------------------------------
// Dalvik Executable (classes.dex 035) Assembler
// Generates a complete, checksummed MainActivity WebView APK bytecode module
// ---------------------------------------------------------------------------
function encodeUleb128(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return Buffer.from(bytes);
}

function encodeMutf8StringItem(str: string): Buffer {
  const utf8 = Buffer.from(str, 'utf8');
  return Buffer.concat([encodeUleb128(str.length), utf8, Buffer.from([0x00])]);
}

function adler32(buf: Buffer): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

export function encodeClassesDex(packageName: string, websiteUrl: string): Buffer {
  const pkg = sanitizePackageName(packageName);
  const pkgSlash = pkg.replace(/\./g, '/');
  const mainClassDesc = `L${pkgSlash}/MainActivity;`;
  const targetUrl = /^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl || 'web2app.site'}`;

  // 1. Collect & lexicographically sort all unique strings (by UTF-8 byte order)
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

  const uniqueStrings = Array.from(new Set(rawStrings)).sort((a, b) => {
    const ba = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    return Buffer.compare(ba, bb);
  });
  const strIdx = (s: string) => {
    const i = uniqueStrings.indexOf(s);
    if (i < 0) throw new Error(`Missing DEX string: ${s}`);
    return i;
  };

  // 2. Collect & sort type_ids (sorted by descriptor_idx!)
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

  // 3. Collect & sort proto_ids (sorted by return_type_idx, then param type indices)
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

  const compareProtos = (a: ProtoDef, b: ProtoDef): number => {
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
  };
  protoDefs.sort(compareProtos);

  const protoIdx = (ret: string, params: string[]) => {
    const i = protoDefs.findIndex(
      (p) => p.ret === ret && p.params.length === params.length && p.params.every((v, idx) => v === params[idx])
    );
    if (i < 0) throw new Error(`Missing DEX proto: ${ret}(${params.join(',')})`);
    return i;
  };

  // 4. Field IDs (sorted by class_idx, name_idx, type_idx)
  const fieldDefs = [
    { cls: mainClassDesc, type: 'Landroid/webkit/WebView;', name: 'webView' },
  ];
  const fieldIdx = 0;

  // 5. Method IDs (sorted by class_idx, name_idx, proto_idx)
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

  // 6. Assemble Dalvik bytecode for MainActivity's 3 methods
  const encodeCodeItem = (registersSize: number, insSize: number, outsSize: number, codeUnits: number[]): Buffer => {
    const hdr = Buffer.alloc(16);
    hdr.writeUInt16LE(registersSize, 0);
    hdr.writeUInt16LE(insSize, 2);
    hdr.writeUInt16LE(outsSize, 4);
    hdr.writeUInt16LE(0, 6); // tries_size
    hdr.writeUInt32LE(0, 8); // debug_info_off
    hdr.writeUInt32LE(codeUnits.length, 12);

    const insns = Buffer.alloc(codeUnits.length * 2);
    for (let i = 0; i < codeUnits.length; i++) {
      insns.writeUInt16LE(codeUnits[i] & 0xffff, i * 2);
    }
    let out = Buffer.concat([hdr, insns]);
    const pad = (4 - (out.length % 4)) % 4;
    if (pad > 0) out = Buffer.concat([out, Buffer.alloc(pad)]);
    return out;
  };

  const mActInit = mIdx('Landroid/app/Activity;', '<init>', 'V', []);
  const mActOnCreate = mIdx('Landroid/app/Activity;', 'onCreate', 'V', ['Landroid/os/Bundle;']);
  const mActOnBack = mIdx('Landroid/app/Activity;', 'onBackPressed', 'V', []);
  const mActSetContent = mIdx('Landroid/app/Activity;', 'setContentView', 'V', ['Landroid/view/View;']);
  const mViewFitsSys = mIdx('Landroid/view/View;', 'setFitsSystemWindows', 'V', ['Z']);
  const mWsJs = mIdx('Landroid/webkit/WebSettings;', 'setJavaScriptEnabled', 'V', ['Z']);
  const mWsDom = mIdx('Landroid/webkit/WebSettings;', 'setDomStorageEnabled', 'V', ['Z']);
  const mWsWide = mIdx('Landroid/webkit/WebSettings;', 'setUseWideViewPort', 'V', ['Z']);
  const mWsOverview = mIdx('Landroid/webkit/WebSettings;', 'setLoadWithOverviewMode', 'V', ['Z']);
  const mWsSupportZoom = mIdx('Landroid/webkit/WebSettings;', 'setSupportZoom', 'V', ['Z']);
  const mWsBuiltInZoom = mIdx('Landroid/webkit/WebSettings;', 'setBuiltInZoomControls', 'V', ['Z']);
  const mWsDisplayZoom = mIdx('Landroid/webkit/WebSettings;', 'setDisplayZoomControls', 'V', ['Z']);
  const mWsTextZoom = mIdx('Landroid/webkit/WebSettings;', 'setTextZoom', 'V', ['I']);
  const mWvInit = mIdx('Landroid/webkit/WebView;', '<init>', 'V', ['Landroid/content/Context;']);
  const mWvGetSettings = mIdx('Landroid/webkit/WebView;', 'getSettings', 'Landroid/webkit/WebSettings;', []);
  const mWvSetScrollStyle = mIdx('Landroid/view/View;', 'setScrollBarStyle', 'V', ['I']);
  const mWvSetClient = mIdx('Landroid/webkit/WebView;', 'setWebViewClient', 'V', ['Landroid/webkit/WebViewClient;']);
  const mWvLoadUrl = mIdx('Landroid/webkit/WebView;', 'loadUrl', 'V', ['Ljava/lang/String;']);
  const mWvCanGoBack = mIdx('Landroid/webkit/WebView;', 'canGoBack', 'Z', []);
  const mWvGoBack = mIdx('Landroid/webkit/WebView;', 'goBack', 'V', []);
  const mWvcInit = mIdx('Landroid/webkit/WebViewClient;', '<init>', 'V', []);

  const tWebView = typeIdx('Landroid/webkit/WebView;');
  const tWebViewClient = typeIdx('Landroid/webkit/WebViewClient;');
  const sTargetUrl = strIdx(targetUrl);

  // Method 1: <init>()V
  const codeInit = encodeCodeItem(1, 1, 1, [
    0x1070, mActInit, 0x0000, // invoke-direct {v0}, Activity.<init>()V
    0x000e, // return-void
  ]);

  // Method 2: onCreate(Bundle)V  (v3 = this, v4 = Bundle)
  const codeOnCreate = encodeCodeItem(5, 2, 2, [
    0x206f, mActOnCreate, 0x0043, // invoke-super {v3, v4}, Activity.onCreate(Bundle)V
    0x0022, tWebView, // new-instance v0, WebView
    0x2070, mWvInit, 0x0030, // invoke-direct {v0, v3}, WebView.<init>(Context)V
    0x305b, fieldIdx, // iput-object v0, v3, MainActivity.webView
    0x1212, // const/4 v2, 1 (true)
    0x206e, mViewFitsSys, 0x0020, // invoke-virtual {v0, v2}, View.setFitsSystemWindows(true)V
    0x0212, // const/4 v2, 0 (SCROLLBARS_INSIDE_OVERLAY)
    0x206e, mWvSetScrollStyle, 0x0020, // invoke-virtual {v0, v2}, WebView.setScrollBarStyle(0)V
    0x106e, mWvGetSettings, 0x0000, // invoke-virtual {v0}, WebView.getSettings()
    0x010c, // move-result-object v1
    0x1212, // const/4 v2, 1 (true)
    0x206e, mWsJs, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setJavaScriptEnabled(true)V
    0x206e, mWsDom, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setDomStorageEnabled(true)V
    0x206e, mWsWide, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setUseWideViewPort(true)V
    0x206e, mWsOverview, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setLoadWithOverviewMode(true)V
    0x0212, // const/4 v2, 0 (false)
    0x206e, mWsSupportZoom, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setSupportZoom(false)V
    0x206e, mWsBuiltInZoom, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setBuiltInZoomControls(false)V
    0x206e, mWsDisplayZoom, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setDisplayZoomControls(false)V
    0x0213, 0x0064, // const/16 v2, 100
    0x206e, mWsTextZoom, 0x0021, // invoke-virtual {v1, v2}, WebSettings.setTextZoom(100)V
    0x0222, tWebViewClient, // new-instance v2, WebViewClient
    0x1070, mWvcInit, 0x0002, // invoke-direct {v2}, WebViewClient.<init>()V
    0x206e, mWvSetClient, 0x0020, // invoke-virtual {v0, v2}, WebView.setWebViewClient(WebViewClient)V
    0x021a, sTargetUrl, // const-string v2, targetUrl
    0x206e, mWvLoadUrl, 0x0020, // invoke-virtual {v0, v2}, WebView.loadUrl(String)V
    0x206e, mActSetContent, 0x0003, // invoke-virtual {v3, v0}, Activity.setContentView(View)V
    0x000e, // return-void
  ]);

  // Method 3: onBackPressed()V  (v2 = this)
  const codeOnBackPressed = encodeCodeItem(3, 1, 1, [
    0x2054, fieldIdx, // PC 0..1: iget-object v0, v2, MainActivity.webView
    0x0038, 0x000c, // PC 2..3: if-eqz v0, +12 (-> PC 14)
    0x106e, mWvCanGoBack, 0x0000, // PC 4..6: invoke-virtual {v0}, WebView.canGoBack()Z
    0x010a, // PC 7: move-result v1
    0x0138, 0x0006, // PC 8..9: if-eqz v1, +6 (-> PC 14)
    0x106e, mWvGoBack, 0x0000, // PC 10..12: invoke-virtual {v0}, WebView.goBack()V
    0x000e, // PC 13: return-void
    0x106f, mActOnBack, 0x0002, // PC 14..16: invoke-super {v2}, Activity.onBackPressed()V
    0x000e, // PC 17: return-void
  ]);

  // 7. Compute fixed header & table sizes
  const headerSize = 112;
  const stringIdsOffset = headerSize;
  const stringIdsSize = uniqueStrings.length * 4;
  const typeIdsOffset = stringIdsOffset + stringIdsSize;
  const typeIdsSize = uniqueTypes.length * 4;
  const protoIdsOffset = typeIdsOffset + typeIdsSize;
  const protoIdsSize = protoDefs.length * 12;
  const fieldIdsOffset = protoIdsOffset + protoIdsSize;
  const fieldIdsSize = fieldDefs.length * 8;
  const methodIdsOffset = fieldIdsOffset + fieldIdsSize;
  const methodIdsSize = methodDefs.length * 8;
  const classDefsOffset = methodIdsOffset + methodIdsSize;
  const classDefsSize = 1 * 32;

  const dataOffset = classDefsOffset + classDefsSize;
  let dataCursor = dataOffset;
  const dataChunks: Buffer[] = [];

  const appendData = (buf: Buffer, align4 = false): number => {
    if (align4) {
      const pad = (4 - (dataCursor % 4)) % 4;
      if (pad > 0) {
        dataChunks.push(Buffer.alloc(pad));
        dataCursor += pad;
      }
    }
    const off = dataCursor;
    dataChunks.push(buf);
    dataCursor += buf.length;
    return off;
  };

  // Write type_list items for protos with params (4-byte aligned)
  const protoParamOffsets = protoDefs.map((p) => {
    if (p.params.length === 0) return 0;
    const tl = Buffer.alloc(4 + p.params.length * 2);
    tl.writeUInt32LE(p.params.length, 0);
    p.params.forEach((pt, idx) => tl.writeUInt16LE(typeIdx(pt), 4 + idx * 2));
    return appendData(tl, true);
  });

  // Write code_items (4-byte aligned)
  const codeInitOffset = appendData(codeInit, true);
  const codeOnBackOffset = appendData(codeOnBackPressed, true);
  const codeOnCreateOffset = appendData(codeOnCreate, true);

  // Write string_data_items
  const stringDataOffsets = uniqueStrings.map((s) => appendData(encodeMutf8StringItem(s), false));

  // Write class_data_item (ordered by method_idx!)
  const ownMethods = [
    { idx: mIdx(mainClassDesc, '<init>', 'V', []), flags: 0x10001, codeOff: codeInitOffset }, // ACC_PUBLIC | ACC_CONSTRUCTOR
    { idx: mIdx(mainClassDesc, 'onBackPressed', 'V', []), flags: 0x0001, codeOff: codeOnBackOffset }, // ACC_PUBLIC
    { idx: mIdx(mainClassDesc, 'onCreate', 'V', ['Landroid/os/Bundle;']), flags: 0x0001, codeOff: codeOnCreateOffset }, // ACC_PUBLIC
  ].sort((a, b) => a.idx - b.idx);

  const classDataParts: Buffer[] = [
    encodeUleb128(0), // static_fields_size
    encodeUleb128(1), // instance_fields_size
    encodeUleb128(0), // direct_methods_size (Wait: <init> IS a direct method in DEX!)
  ];
  // Re-split ownMethods into direct (<init>) and virtual (onBackPressed, onCreate)!
  const directMethods = ownMethods.filter((m) => m.codeOff === codeInitOffset);
  const virtualMethods = ownMethods.filter((m) => m.codeOff !== codeInitOffset).sort((a, b) => a.idx - b.idx);

  classDataParts.length = 0;
  classDataParts.push(
    encodeUleb128(0), // static_fields_size
    encodeUleb128(1), // instance_fields_size
    encodeUleb128(directMethods.length),
    encodeUleb128(virtualMethods.length),
    // instance_field: webView (ACC_PRIVATE = 0x0002)
    encodeUleb128(fieldIdx),
    encodeUleb128(0x0002)
  );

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
  const classDataOffset = appendData(Buffer.concat(classDataParts), false);

  // Align before map_list
  const mapEntries: Array<[number, number, number]> = [
    [0x0000, 1, 0], // header_item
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

  const mapBuf = Buffer.alloc(4 + mapEntries.length * 12);
  mapBuf.writeUInt32LE(mapEntries.length, 0);
  mapEntries.forEach(([type, size, off], i) => {
    const p = 4 + i * 12;
    mapBuf.writeUInt16LE(type, p);
    mapBuf.writeUInt16LE(0, p + 2);
    mapBuf.writeUInt32LE(size, p + 4);
    mapBuf.writeUInt32LE(off, p + 8);
  });
  appendData(mapBuf, true);

  const fileSize = dataCursor;
  const dex = Buffer.alloc(fileSize);

  // Write tables
  stringDataOffsets.forEach((off, i) => dex.writeUInt32LE(off, stringIdsOffset + i * 4));
  uniqueTypes.forEach((t, i) => dex.writeUInt32LE(strIdx(t), typeIdsOffset + i * 4));
  protoDefs.forEach((p, i) => {
    const off = protoIdsOffset + i * 12;
    dex.writeUInt32LE(strIdx(p.shorty), off);
    dex.writeUInt32LE(typeIdx(p.ret), off + 4);
    dex.writeUInt32LE(protoParamOffsets[i], off + 8);
  });
  fieldDefs.forEach((f, i) => {
    const off = fieldIdsOffset + i * 8;
    dex.writeUInt16LE(typeIdx(f.cls), off);
    dex.writeUInt16LE(typeIdx(f.type), off + 2);
    dex.writeUInt32LE(strIdx(f.name), off + 4);
  });
  methodDefs.forEach((m, i) => {
    const off = methodIdsOffset + i * 8;
    dex.writeUInt16LE(typeIdx(m.cls), off);
    dex.writeUInt16LE(protoIdx(m.ret, m.params), off + 2);
    dex.writeUInt32LE(strIdx(m.name), off + 4);
  });

  // class_def_item
  dex.writeUInt32LE(typeIdx(mainClassDesc), classDefsOffset); // class_idx
  dex.writeUInt32LE(0x0001, classDefsOffset + 4); // access_flags = ACC_PUBLIC
  dex.writeUInt32LE(typeIdx('Landroid/app/Activity;'), classDefsOffset + 8); // superclass_idx
  dex.writeUInt32LE(0, classDefsOffset + 12); // interfaces_off
  dex.writeUInt32LE(0xffffffff, classDefsOffset + 16); // source_file_idx = NO_INDEX
  dex.writeUInt32LE(0, classDefsOffset + 20); // annotations_off
  dex.writeUInt32LE(classDataOffset, classDefsOffset + 24); // class_data_off
  dex.writeUInt32LE(0, classDefsOffset + 28); // static_values_off

  // Copy data section
  Buffer.concat(dataChunks).copy(dex, dataOffset);

  // Header
  Buffer.from('dex\n035\0', 'ascii').copy(dex, 0);
  dex.writeUInt32LE(fileSize, 32);
  dex.writeUInt32LE(112, 36); // header_size
  dex.writeUInt32LE(0x12345678, 40); // endian_tag
  dex.writeUInt32LE(0, 44); // link_size
  dex.writeUInt32LE(0, 48); // link_off
  dex.writeUInt32LE(mapOffset, 52); // map_off
  dex.writeUInt32LE(uniqueStrings.length, 56);
  dex.writeUInt32LE(stringIdsOffset, 60);
  dex.writeUInt32LE(uniqueTypes.length, 64);
  dex.writeUInt32LE(typeIdsOffset, 68);
  dex.writeUInt32LE(protoDefs.length, 72);
  dex.writeUInt32LE(protoIdsOffset, 76);
  dex.writeUInt32LE(fieldDefs.length, 80);
  dex.writeUInt32LE(fieldIdsOffset, 84);
  dex.writeUInt32LE(methodDefs.length, 88);
  dex.writeUInt32LE(methodIdsOffset, 92);
  dex.writeUInt32LE(1, 96); // class_defs_size
  dex.writeUInt32LE(classDefsOffset, 100);
  dex.writeUInt32LE(fileSize - dataOffset, 104); // data_size
  dex.writeUInt32LE(dataOffset, 108); // data_off

  // SHA-1 signature (bytes 32..end -> stored at 12..31)
  const sha1 = crypto.createHash('sha1').update(dex.subarray(32)).digest();
  sha1.copy(dex, 12);

  // Adler-32 checksum (bytes 12..end -> stored at 8..11)
  dex.writeUInt32LE(adler32(dex.subarray(12)), 8);

  return dex;
}

// ---------------------------------------------------------------------------
// 4-Byte Zipaligned ZIP + APK Signature Scheme v1, v2 & v3 Builder
// ---------------------------------------------------------------------------
interface ZipInputEntry {
  name: string;
  data: Buffer;
  store?: boolean; // uncompressed (required for resources.arsc & aligned assets)
  align?: number; // 4 for zipalign
}

interface WrittenEntryRecord {
  nameBuf: Buffer;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  method: number;
  localHeaderOffset: number;
  extraField: Buffer;
}

function buildZipAlignedArchive(entries: ZipInputEntry[]): {
  section1Entries: Buffer;
  section3CentralDir: Buffer;
  eocdOffsetValue: number;
  entryCount: number;
} {
  const localParts: Buffer[] = [];
  const records: WrittenEntryRecord[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const crc = zlib.crc32(entry.data) >>> 0;
    const useStore = entry.store === true;
    const compressed = useStore ? entry.data : zlib.deflateRawSync(entry.data, { level: 6 });
    const method = useStore ? 0 : 8;

    let extraField = Buffer.alloc(0);
    if (useStore && entry.align && entry.align > 1) {
      const dataStart = offset + 30 + nameBuf.length;
      const mod = dataStart % entry.align;
      if (mod !== 0) {
        const padBytes = entry.align - mod;
        extraField = Buffer.alloc(padBytes, 0);
      }
    }

    const localHeader = Buffer.alloc(30 + nameBuf.length + extraField.length);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(extraField.length, 28);
    nameBuf.copy(localHeader, 30);
    if (extraField.length > 0) extraField.copy(localHeader, 30 + nameBuf.length);

    records.push({
      nameBuf,
      crc32: crc,
      compressedSize: compressed.length,
      uncompressedSize: entry.data.length,
      method,
      localHeaderOffset: offset,
      extraField,
    });

    localParts.push(localHeader, compressed);
    offset += localHeader.length + compressed.length;
  }

  const cdParts: Buffer[] = [];
  for (const rec of records) {
    const cd = Buffer.alloc(46 + rec.nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0); // Central directory header signature
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cd.writeUInt16LE(rec.method, 10);
    cd.writeUInt16LE(0, 12); // mod time
    cd.writeUInt16LE(0x5421, 14); // mod date
    cd.writeUInt32LE(rec.crc32, 16);
    cd.writeUInt32LE(rec.compressedSize, 20);
    cd.writeUInt32LE(rec.uncompressedSize, 24);
    cd.writeUInt16LE(rec.nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra length (in CD)
    cd.writeUInt16LE(0, 32); // comment length
    cd.writeUInt16LE(0, 34); // disk start
    cd.writeUInt16LE(0, 36); // internal attrs
    cd.writeUInt32LE(0, 38); // external attrs
    cd.writeUInt32LE(rec.localHeaderOffset, 42);
    rec.nameBuf.copy(cd, 46);
    cdParts.push(cd);
  }

  return {
    section1Entries: Buffer.concat(localParts),
    section3CentralDir: Buffer.concat(cdParts),
    eocdOffsetValue: offset,
    entryCount: records.length,
  };
}

function buildEocd(entryCount: number, cdSize: number, cdOffset: number): Buffer {
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entryCount, 8);
  eocd.writeUInt16LE(entryCount, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);
  return eocd;
}

function lpBytes(buf: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32LE(buf.length, 0);
  return Buffer.concat([len, buf]);
}

function computeApkV2Digest(section1: Buffer, section3: Buffer, section4ForDigest: Buffer): Buffer {
  const chunkDigests: Buffer[] = [];
  const processSection = (sec: Buffer) => {
    const CHUNK = 1048576; // 1 MB
    for (let pos = 0; pos < sec.length; pos += CHUNK) {
      const slice = sec.subarray(pos, Math.min(pos + CHUNK, sec.length));
      const prefix = Buffer.alloc(5);
      prefix[0] = 0xa5;
      prefix.writeUInt32LE(slice.length, 1);
      chunkDigests.push(crypto.createHash('sha256').update(prefix).update(slice).digest());
    }
  };
  processSection(section1);
  processSection(section3);
  processSection(section4ForDigest);

  const topPrefix = Buffer.alloc(5);
  topPrefix[0] = 0x5a;
  topPrefix.writeUInt32LE(chunkDigests.length, 1);
  return crypto.createHash('sha256').update(topPrefix).update(Buffer.concat(chunkDigests)).digest();
}

function buildApkSigningBlock(
  section1: Buffer,
  section3: Buffer,
  entryCount: number,
  creds: SigningCredentials,
  minSdk: number
): Buffer {
  const eocdBeforeSigning = buildEocd(entryCount, section3.length, section1.length);
  const contentDigest = computeApkV2Digest(section1, section3, eocdBeforeSigning);

  const SIG_ALG_RSA_PKCS1_SHA256 = 0x0103;
  const sigAlgBuf = Buffer.alloc(4);
  sigAlgBuf.writeUInt32LE(SIG_ALG_RSA_PKCS1_SHA256, 0);

  const digestEntry = lpBytes(Buffer.concat([sigAlgBuf, lpBytes(contentDigest)]));
  const digestsSeq = lpBytes(digestEntry);
  const certsSeq = lpBytes(lpBytes(creds.certificateDer));

  // --- V2 Signer (ID: 0x7109871a) ---
  const v2SignedData = Buffer.concat([
    digestsSeq,
    certsSeq,
    lpBytes(Buffer.alloc(0)), // additional attributes
  ]);
  const v2Sig = crypto.createSign('RSA-SHA256').update(v2SignedData).sign(creds.privateKeyPem);
  const v2SignaturesSeq = lpBytes(lpBytes(Buffer.concat([sigAlgBuf, lpBytes(v2Sig)])));
  const v2Signer = Buffer.concat([
    lpBytes(v2SignedData),
    v2SignaturesSeq,
    lpBytes(creds.publicKeyDer),
  ]);
  const v2BlockValue = lpBytes(lpBytes(v2Signer));

  // --- V3 Signer (ID: 0xf05368c0) ---
  const sdkRange = Buffer.alloc(8);
  sdkRange.writeUInt32LE(minSdk, 0);
  sdkRange.writeUInt32LE(0x7fffffff, 4);
  const v3SignedData = Buffer.concat([
    digestsSeq,
    certsSeq,
    sdkRange,
    lpBytes(Buffer.alloc(0)), // additional attributes
  ]);
  const v3Sig = crypto.createSign('RSA-SHA256').update(v3SignedData).sign(creds.privateKeyPem);
  const v3SignaturesSeq = lpBytes(lpBytes(Buffer.concat([sigAlgBuf, lpBytes(v3Sig)])));
  const v3Signer = Buffer.concat([
    lpBytes(v3SignedData),
    sdkRange,
    v3SignaturesSeq,
    lpBytes(creds.publicKeyDer),
  ]);
  const v3BlockValue = lpBytes(lpBytes(v3Signer));

  const buildPair = (id: number, val: Buffer): Buffer => {
    const pairLen = 4 + val.length;
    const hdr = Buffer.alloc(12);
    hdr.writeBigUInt64LE(BigInt(pairLen), 0);
    hdr.writeUInt32LE(id >>> 0, 8);
    return Buffer.concat([hdr, val]);
  };

  const pairs = Buffer.concat([
    buildPair(0x7109871a, v2BlockValue),
    buildPair(0xf05368c0, v3BlockValue),
  ]);

  // Pad signing block so total block size is a multiple of 4096 bytes (matches apksigner!)
  // Total = 8 (size_top) + pairs.length + padding + 8 (size_bottom) + 16 (magic)
  const rawTotal = 8 + pairs.length + 8 + 16;
  const rem = rawTotal % 4096;
  let paddingPair = Buffer.alloc(0);
  if (rem !== 0) {
    let padPayloadLen = 4096 - rem - 12; // 12 = uint64 len + uint32 id
    if (padPayloadLen < 0) padPayloadLen += 4096;
    paddingPair = buildPair(0x42726577, Buffer.alloc(padPayloadLen)); // VERITY_PADDING_BLOCK_ID
  }

  const allPairs = Buffer.concat([pairs, paddingPair]);
  const sizeValue = BigInt(allPairs.length + 8 + 16); // everything except top uint64 size
  const sizeTop = Buffer.alloc(8);
  sizeTop.writeBigUInt64LE(sizeValue, 0);
  const sizeBottom = Buffer.alloc(8);
  sizeBottom.writeBigUInt64LE(sizeValue, 0);
  const magic = Buffer.from('APK Sig Block 42', 'ascii');

  return Buffer.concat([sizeTop, allPairs, sizeBottom, magic]);
}

// ---------------------------------------------------------------------------
// Public API: Build Complete, Binary-Valid, Zipaligned, v1+v2+v3 Signed APK
// ---------------------------------------------------------------------------
export function sanitizePackageName(raw: string): string {
  const cleaned = (raw || 'com.web2app.app')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  const parts = cleaned.split('.').map((seg) => (/^[a-z]/.test(seg) ? seg : `a${seg}`)).filter(Boolean);
  if (parts.length < 2) return 'com.web2app.app';
  return parts.join('.');
}

export function buildSignedAndroidApk(cfg: ApkBuildConfig): Buffer {
  const pkg = sanitizePackageName(cfg.packageName);
  const minSdk = Math.max(21, Math.min(35, cfg.minSdk || 24));
  const creds = getSigningCredentials();

  const manifestBin = encodeBinaryAndroidManifest({ ...cfg, packageName: pkg, minSdk });
  const resourcesBin = encodeResourcesArsc(pkg, cfg.appName);
  const classesDexBin = encodeClassesDex(pkg, cfg.websiteUrl);
  const customIconPng = decodePngDataUrl(cfg.iconUrl);
  const iconPngBin = customIconPng || generateLauncherIconPng(cfg.splashBgColor || '#4F46E5', 192);
  const roundIconPngBin = decodePngDataUrl(cfg.iconRoundUrl) || iconPngBin;
  const webConfigBin = Buffer.from(
    JSON.stringify(
      {
        appName: cfg.appName,
        packageName: pkg,
        versionName: cfg.versionName,
        versionCode: cfg.versionCode,
        websiteUrl: cfg.websiteUrl,
        minSdk,
        targetSdk: cfg.targetSdk || 35,
        hasCustomIcon: Boolean(customIconPng),
        signed: ['v1-JAR', 'v2-APK', 'v3-APK'],
        builtAt: new Date().toISOString(),
      },
      null,
      2
    ),
    'utf8'
  );

  // Content files (sorted cleanly)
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
    const digestB64 = crypto.createHash('sha256').update(f.data).digest('base64');
    const section = `Name: ${f.name}\r\nSHA-256-Digest: ${digestB64}\r\n\r\n`;
    manifestLines.push(`Name: ${f.name}`, `SHA-256-Digest: ${digestB64}`, '');
    const secDigestB64 = crypto.createHash('sha256').update(Buffer.from(section, 'utf8')).digest('base64');
    sfSectionEntries.push(`Name: ${f.name}\r\nSHA-256-Digest: ${secDigestB64}\r\n\r\n`);
  }

  const manifestMfBuf = Buffer.from(manifestLines.join('\r\n'), 'utf8');
  const manifestWholeDigest = crypto.createHash('sha256').update(manifestMfBuf).digest('base64');
  const mainAttributesBlock = `Signature-Version: 1.0\r\nCreated-By: Web2App Studio APK Signer\r\nSHA-256-Digest-Manifest: ${manifestWholeDigest}\r\nX-Android-APK-Signed: 2, 3\r\n\r\n`;
  const mainAttrDigest = crypto.createHash('sha256').update(Buffer.from(mainAttributesBlock, 'utf8')).digest('base64');

  const certSfStr =
    `Signature-Version: 1.0\r\n` +
    `Created-By: Web2App Studio APK Signer\r\n` +
    `SHA-256-Digest-Manifest-Main-Attributes: ${mainAttrDigest}\r\n` +
    `SHA-256-Digest-Manifest: ${manifestWholeDigest}\r\n` +
    `X-Android-APK-Signed: 2, 3\r\n\r\n` +
    sfSectionEntries.join('');
  const certSfBuf = Buffer.from(certSfStr, 'utf8');
  const certRsaBuf = buildPkcs7CertRsa(certSfBuf, creds);

  const allEntries: ZipInputEntry[] = [
    ...contentFiles,
    { name: 'META-INF/MANIFEST.MF', data: manifestMfBuf, store: false },
    { name: 'META-INF/CERT.SF', data: certSfBuf, store: false },
    { name: 'META-INF/CERT.RSA', data: certRsaBuf, store: false },
  ];

  // Build 4-byte zipaligned ZIP sections
  const { section1Entries, section3CentralDir, entryCount } = buildZipAlignedArchive(allEntries);

  // Build APK Signing Block (v2 + v3)
  const signingBlock = buildApkSigningBlock(section1Entries, section3CentralDir, entryCount, creds, minSdk);

  // Final EOCD points to shifted Central Directory offset
  const finalCdOffset = section1Entries.length + signingBlock.length;
  const finalEocd = buildEocd(entryCount, section3CentralDir.length, finalCdOffset);

  return Buffer.concat([section1Entries, signingBlock, section3CentralDir, finalEocd]);
}

// ---------------------------------------------------------------------------
// APK Inspector & Re-Signer (Parses uploaded APKs & diagnoses / re-signs)
// ---------------------------------------------------------------------------
export interface ApkInspectionReport {
  validZip: boolean;
  hasBinaryManifest: boolean;
  hasPlainTextManifest: boolean;
  hasResourcesArsc: boolean;
  hasValidDex: boolean;
  hasFakeNativeLibs: boolean;
  hasV1Signature: boolean;
  hasV2Signature: boolean;
  hasV3Signature: boolean;
  isZipAligned: boolean;
  issues: string[];
  fileList: string[];
}

export function inspectApkBuffer(apkBuffer: Buffer): ApkInspectionReport {
  const report: ApkInspectionReport = {
    validZip: false,
    hasBinaryManifest: false,
    hasPlainTextManifest: false,
    hasResourcesArsc: false,
    hasValidDex: false,
    hasFakeNativeLibs: false,
    hasV1Signature: false,
    hasV2Signature: false,
    hasV3Signature: false,
    isZipAligned: false,
    issues: [],
    fileList: [],
  };

  if (!apkBuffer || apkBuffer.length < 22 || apkBuffer.readUInt32LE(0) !== 0x04034b50) {
    report.issues.push('File is not a valid ZIP/APK archive.');
    return report;
  }
  report.validZip = true;

  // Check for APK Sig Block 42 magic
  const sigMagicIdx = apkBuffer.indexOf(Buffer.from('APK Sig Block 42', 'ascii'));
  if (sigMagicIdx > 16) {
    // Check scheme IDs inside signing block
    const blockEnd = sigMagicIdx + 16;
    const sizeBottom = Number(apkBuffer.readBigUInt64LE(sigMagicIdx - 8));
    const blockStart = blockEnd - sizeBottom - 8;
    if (blockStart > 0 && blockStart < sigMagicIdx) {
      const blockSlice = apkBuffer.subarray(blockStart, sigMagicIdx - 8);
      if (blockSlice.includes(Buffer.from([0x1a, 0x87, 0x09, 0x71]))) report.hasV2Signature = true;
      if (blockSlice.includes(Buffer.from([0xc0, 0x68, 0x53, 0xf0]))) report.hasV3Signature = true;
    }
  }

  // Find EOCD
  let eocdPos = -1;
  for (let i = apkBuffer.length - 22; i >= Math.max(0, apkBuffer.length - 65558); i--) {
    if (apkBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    report.issues.push('Missing ZIP End of Central Directory (EOCD).');
    return report;
  }

  const cdOffset = apkBuffer.readUInt32LE(eocdPos + 16);
  const totalEntries = apkBuffer.readUInt16LE(eocdPos + 10);
  let cursor = cdOffset;
  let hasManifestMf = false;
  let hasCertSf = false;
  let hasCertRsa = false;
  let arscAligned = true;

  for (let i = 0; i < totalEntries && cursor + 46 <= eocdPos; i++) {
    if (apkBuffer.readUInt32LE(cursor) !== 0x02014b50) break;
    const method = apkBuffer.readUInt16LE(cursor + 10);
    const uncompressedSize = apkBuffer.readUInt32LE(cursor + 24);
    const nameLen = apkBuffer.readUInt16LE(cursor + 28);
    const extraLen = apkBuffer.readUInt16LE(cursor + 30);
    const commentLen = apkBuffer.readUInt16LE(cursor + 32);
    const localOff = apkBuffer.readUInt32LE(cursor + 42);
    const name = apkBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    report.fileList.push(name);

    const localNameLen = apkBuffer.readUInt16LE(localOff + 26);
    const localExtraLen = apkBuffer.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const compSize = apkBuffer.readUInt32LE(cursor + 20);
    const rawPayload = apkBuffer.subarray(dataStart, dataStart + compSize);

    const getPayload = (): Buffer => {
      if (method === 0) return rawPayload;
      if (method === 8) return zlib.inflateRawSync(rawPayload);
      return Buffer.alloc(0);
    };

    if (name === 'AndroidManifest.xml') {
      try {
        const mf = getPayload();
        if (mf.length >= 8 && mf.readUInt16LE(0) === 0x0003) {
          report.hasBinaryManifest = true;
        } else if (mf.toString('utf8', 0, 20).includes('<?xml') || mf.toString('utf8', 0, 20).includes('<manifest')) {
          report.hasPlainTextManifest = true;
        }
      } catch {
        // ignore
      }
    } else if (name === 'resources.arsc') {
      report.hasResourcesArsc = true;
      if (method !== 0 || dataStart % 4 !== 0) arscAligned = false;
    } else if (name === 'classes.dex') {
      try {
        const dex = getPayload();
        if (dex.length > 112 && dex.subarray(0, 4).toString('ascii') === 'dex\n') {
          const expectedAdler = adler32(dex.subarray(12));
          if (dex.readUInt32LE(8) === expectedAdler) {
            report.hasValidDex = true;
          }
        }
      } catch {
        // ignore
      }
    } else if (name.endsWith('.so') && uncompressedSize > 0) {
      try {
        const so = getPayload();
        // Check if ELF header is mostly zeroed stub
        if (so.length > 64 && so.subarray(64, 128).every((b) => b === 0)) {
          report.hasFakeNativeLibs = true;
        }
      } catch {
        // ignore
      }
    } else if (name === 'META-INF/MANIFEST.MF') hasManifestMf = true;
    else if (name === 'META-INF/CERT.SF') hasCertSf = true;
    else if (name.endsWith('.RSA') || name.endsWith('.EC') || name.endsWith('.DSA')) hasCertRsa = true;

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  report.hasV1Signature = hasManifestMf && hasCertSf && hasCertRsa;
  report.isZipAligned = arscAligned;

  if (report.hasPlainTextManifest) {
    report.issues.push('AndroidManifest.xml is plain-text XML instead of compiled Android Binary XML (AXML).');
  } else if (!report.hasBinaryManifest) {
    report.issues.push('Missing or invalid binary AndroidManifest.xml.');
  }
  if (!report.hasResourcesArsc) {
    report.issues.push('Missing compiled resources.arsc table.');
  }
  if (!report.hasValidDex) {
    report.issues.push('classes.dex is missing, empty, or fails Adler32/DEX bytecode validation.');
  }
  if (report.hasFakeNativeLibs) {
    report.issues.push('Contains invalid/placeholder .so native libraries.');
  }
  if (!report.hasV2Signature) {
    report.issues.push('Missing APK Signature Scheme v2 block (required for targetSdk 30+ on Android 11+).');
  }
  if (!report.hasV1Signature) {
    report.issues.push('Missing complete v1 JAR signature (META-INF/CERT.RSA).');
  }
  if (!report.isZipAligned) {
    report.issues.push('resources.arsc is not 4-byte zipaligned and uncompressed.');
  }

  return report;
}
