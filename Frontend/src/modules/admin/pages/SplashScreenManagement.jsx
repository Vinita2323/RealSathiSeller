import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, RotateCcw, Save, Upload, X } from 'lucide-react';
import { splashService, DEFAULT_SPLASH_IMAGE } from '../../../services/splashService';
import { getImageUrl } from '../../../utils/imageUtils';
import { SplashContent } from '../../user/pages/SplashScreen';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_SIZE_MB = 5;

const SplashScreenManagement = () => {
  const [savedImage, setSavedImage] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [file, setFile] = useState(null);
  const [filePreview, setFilePreview] = useState('');
  const [busy, setBusy] = useState(''); // '' | 'save' | 'reset'
  const [message, setMessage] = useState(null); // { text, isError }
  const inputRef = useRef(null);

  useEffect(() => {
    let active = true;
    splashService.getSettings()
      .then((res) => { if (active) setSavedImage(res?.settings?.heroImage || ''); })
      .catch(() => { if (active) setMessage({ text: 'Could not load the current image.', isError: true }); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  // Local preview of the chosen file, released when it changes
  useEffect(() => {
    if (!file) {
      setFilePreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleSelect = (e) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (!picked) return;
    if (!ALLOWED_TYPES.includes(picked.type)) {
      setMessage({ text: 'Please choose a PNG, JPG, WEBP or GIF image.', isError: true });
      return;
    }
    if (picked.size > MAX_SIZE_MB * 1024 * 1024) {
      setMessage({ text: `Image must be smaller than ${MAX_SIZE_MB} MB.`, isError: true });
      return;
    }
    setMessage(null);
    setFile(picked);
  };

  const run = async (kind, getUrl) => {
    setBusy(kind);
    setMessage(null);
    try {
      const res = await splashService.updateHeroImage(await getUrl());
      setSavedImage(res?.settings?.heroImage || '');
      setFile(null);
      setMessage({ text: res?.message || 'Saved', isError: false });
    } catch (err) {
      setMessage({ text: err.response?.data?.message || err.message || 'Something went wrong. Please try again.', isError: true });
    } finally {
      setBusy('');
    }
  };

  const handleSave = () => run('save', async () => {
    const url = await splashService.uploadImage(file);
    if (!url) throw new Error('Image upload failed. Please try again.');
    return url;
  });

  const handleReset = () => {
    if (window.confirm('Restore the default splash screen image?')) run('reset', async () => '');
  };

  const previewImage = filePreview || (savedImage ? getImageUrl(savedImage, DEFAULT_SPLASH_IMAGE) : DEFAULT_SPLASH_IMAGE);

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-8">
      <div>
        <h2 className="text-xl font-bold text-slate-900 m-0">Splash Screen</h2>
        <p className="text-sm text-slate-500 mt-1 mb-0">Change the image customers see when they open the app.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 m-0 flex items-center gap-2">
              <ImageIcon size={17} className="text-[#ff5500]" /> Main image
            </h3>
            {loaded && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                {savedImage ? 'Custom image live' : 'Default image live'}
              </span>
            )}
          </div>

          <input ref={inputRef} type="file" accept={ALLOWED_TYPES.join(',')} onChange={handleSelect} className="hidden" />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={Boolean(busy)}
            className="w-full py-8 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#ff5500] bg-slate-50 cursor-pointer flex flex-col items-center gap-2 disabled:opacity-60"
          >
            <Upload size={24} className="text-[#ff5500]" />
            <span className="text-sm font-semibold text-slate-800">{file ? 'Choose a different image' : 'Choose image'}</span>
            <span className="text-xs text-slate-500">PNG, JPG, WEBP or GIF, up to {MAX_SIZE_MB} MB. A square image (600 x 600 or larger) works best.</span>
          </button>

          {file && (
            <div className="flex items-center justify-between gap-2 text-xs bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
              <span className="truncate text-slate-700">{file.name} (not saved yet)</span>
              <button
                type="button"
                aria-label="Remove selected image"
                onClick={() => setFile(null)}
                disabled={Boolean(busy)}
                className="border-none bg-transparent cursor-pointer text-slate-500 p-0 flex"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {message && (
            <p role="status" className={`text-xs font-semibold m-0 px-3 py-2 rounded-lg border ${message.isError ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
              {message.text}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={!file || Boolean(busy)}
              className="px-4 py-2.5 bg-[#ff5500] hover:bg-[#e64d00] text-white text-sm font-bold rounded-xl border-none cursor-pointer flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {busy === 'save' ? 'Saving...' : 'Save image'}
            </button>
            {savedImage && (
              <button
                type="button"
                onClick={handleReset}
                disabled={Boolean(busy)}
                className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold rounded-xl border border-slate-300 cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {busy === 'reset' ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
                Restore default
              </button>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 m-0 mb-4">Preview</h3>
          <div className="w-full max-w-[320px] h-[600px] mx-auto rounded-[28px] border border-slate-200 shadow-md overflow-hidden flex">
            {loaded && <SplashContent heroImage={previewImage} />}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SplashScreenManagement;
