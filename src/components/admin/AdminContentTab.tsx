import React, { useState, useEffect } from 'react';
import {
  FileText,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  Globe,
  HelpCircle,
  Shield,
  LifeBuoy,
} from 'lucide-react';
import { WebsiteContent } from '../../types';
import { api } from '../../lib/api';

interface AdminContentTabProps {
  content: WebsiteContent | null;
  onRefresh: () => void;
}

export const AdminContentTab: React.FC<AdminContentTabProps> = ({ content: initialContent, onRefresh }) => {
  const [content, setContent] = useState<WebsiteContent | null>(initialContent);
  const [activeSubSection, setActiveSubSection] = useState<'hero' | 'faq' | 'help' | 'legal'>('hero');
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setContent(initialContent);
  }, [initialContent]);

  if (!content) {
    return <div className="p-8 text-center text-slate-500 text-xs">Loading website content...</div>;
  }

  const handleSave = async () => {
    if (!content) return;
    setSaving(true);
    try {
      await api.updateAdminContent(content);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
      onRefresh();
    } catch (err: any) {
      alert('Failed to save website content: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddFaq = () => {
    setContent((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        faqs: [
          ...prev.faqs,
          {
            id: `faq-${Date.now()}`,
            question: 'New Frequently Asked Question?',
            answer: 'Provide clear, comprehensive answer here.',
            category: 'General',
          },
        ],
      };
    });
  };

  const handleRemoveFaq = (id: string) => {
    setContent((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        faqs: prev.faqs.filter((f) => f.id !== id),
      };
    });
  };

  const handleAddArticle = () => {
    setContent((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        helpArticles: [
          ...prev.helpArticles,
          {
            id: `art-${Date.now()}`,
            title: 'New Knowledge Base Article',
            content: 'Write step-by-step guidance here...',
            category: 'Getting Started',
          },
        ],
      };
    });
  };

  const handleRemoveArticle = (id: string) => {
    setContent((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        helpArticles: prev.helpArticles.filter((a) => a.id !== id),
      };
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            <span>Platform Content Management (CMS)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Modify public website copy, hero headers, FAQs, Help Center guides, and Legal terms in real-time.
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center gap-2 transition-colors self-start sm:self-auto"
        >
          {saving ? (
            <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          ) : savedSuccess ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              <span>Saved Successfully</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Publish Content Changes</span>
            </>
          )}
        </button>
      </div>

      {/* Sub navigation */}
      <div className="flex rounded-xl bg-slate-900 border border-slate-800 p-1 text-xs">
        <button
          onClick={() => setActiveSubSection('hero')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
            activeSubSection === 'hero' ? 'bg-indigo-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
          }`}
        >
          Hero & Branding
        </button>
        <button
          onClick={() => setActiveSubSection('faq')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
            activeSubSection === 'faq' ? 'bg-indigo-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
          }`}
        >
          Frequently Asked Questions ({content.faqs?.length || 0})
        </button>
        <button
          onClick={() => setActiveSubSection('help')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
            activeSubSection === 'help' ? 'bg-indigo-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
          }`}
        >
          Help Center Articles ({content.helpArticles?.length || 0})
        </button>
        <button
          onClick={() => setActiveSubSection('legal')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
            activeSubSection === 'legal' ? 'bg-indigo-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
          }`}
        >
          Legal Terms & Support Info
        </button>
      </div>

      {/* Hero Tab */}
      {activeSubSection === 'hero' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white">Homepage Hero Section</h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Main Headline</label>
              <input
                type="text"
                value={content.hero.headline}
                onChange={(e) =>
                  setContent({
                    ...content,
                    hero: { ...content.hero, headline: e.target.value },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Sub-headline Description</label>
              <textarea
                rows={3}
                value={content.hero.subtitle}
                onChange={(e) =>
                  setContent({
                    ...content,
                    hero: { ...content.hero, subtitle: e.target.value },
                  })
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Primary Button Label</label>
                <input
                  type="text"
                  value={content.hero.primaryCta}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      hero: { ...content.hero, primaryCta: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Secondary Button Label</label>
                <input
                  type="text"
                  value={content.hero.secondaryCta}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      hero: { ...content.hero, secondaryCta: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FAQ Tab */}
      {activeSubSection === 'faq' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Frequently Asked Questions</h3>
            <button
              onClick={handleAddFaq}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add FAQ</span>
            </button>
          </div>

          <div className="space-y-3">
            {content.faqs.map((faq, index) => (
              <div key={faq.id} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-2">
                    <input
                      type="text"
                      value={faq.question}
                      onChange={(e) => {
                        const newFaqs = [...content.faqs];
                        newFaqs[index].question = e.target.value;
                        setContent({ ...content, faqs: newFaqs });
                      }}
                      placeholder="Question"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white font-medium"
                    />
                    <textarea
                      rows={2}
                      value={faq.answer}
                      onChange={(e) => {
                        const newFaqs = [...content.faqs];
                        newFaqs[index].answer = e.target.value;
                        setContent({ ...content, faqs: newFaqs });
                      }}
                      placeholder="Answer"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
                    />
                  </div>
                  <button
                    onClick={() => handleRemoveFaq(faq.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Help Articles Tab */}
      {activeSubSection === 'help' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Help Center Articles</h3>
            <button
              onClick={handleAddArticle}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Guide</span>
            </button>
          </div>

          <div className="space-y-3">
            {content.helpArticles.map((art, index) => (
              <div key={art.id} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={art.title}
                        onChange={(e) => {
                          const newArts = [...content.helpArticles];
                          newArts[index].title = e.target.value;
                          setContent({ ...content, helpArticles: newArts });
                        }}
                        placeholder="Article Title"
                        className="flex-1 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white font-medium"
                      />
                      <input
                        type="text"
                        value={art.category}
                        onChange={(e) => {
                          const newArts = [...content.helpArticles];
                          newArts[index].category = e.target.value;
                          setContent({ ...content, helpArticles: newArts });
                        }}
                        placeholder="Category"
                        className="w-40 px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={art.content}
                      onChange={(e) => {
                        const newArts = [...content.helpArticles];
                        newArts[index].content = e.target.value;
                        setContent({ ...content, helpArticles: newArts });
                      }}
                      placeholder="Article body content..."
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-300"
                    />
                  </div>
                  <button
                    onClick={() => handleRemoveArticle(art.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Legal & Support Tab */}
      {activeSubSection === 'legal' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white">Policies & Support Info</h3>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Support Email</label>
              <input
                type="email"
                value={content.supportEmail}
                onChange={(e) => setContent({ ...content, supportEmail: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Terms of Service</label>
              <textarea
                rows={4}
                value={content.termsOfService}
                onChange={(e) => setContent({ ...content, termsOfService: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none font-mono text-[11px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Privacy Policy</label>
              <textarea
                rows={4}
                value={content.privacyPolicy}
                onChange={(e) => setContent({ ...content, privacyPolicy: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none font-mono text-[11px]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
