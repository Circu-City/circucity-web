'use client';

import { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Sparkles, Check, ChevronRight, ChevronLeft, Zap, X, ImageIcon, Leaf } from 'lucide-react';
import { AutoCarbonCalculator } from "@/components/seller/AutoCarbonCalculator";
import { WeightEstimationGuide } from "@/components/seller/WeightEstimationGuide";

const ALL_CATEGORIES = [
  'Books & Textbooks',
  'Furniture',
  'Household & Kitchen',
  'Electronics',
  'Sustainable Fashion',
  'Eco Home',
  'Green Gadgets',
  'Recycled Items',
  'Skincare',
];

type CategoryData = { category: string; subcategories: string[]; attributes: Record<string, string[]> };
const CATEGORY_KEYWORDS: Record<string, CategoryData> = {
  book: { category: 'Books & Textbooks', subcategories: ['Course Literature', 'Books'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'], Language: ['English', 'Swedish'] } },
  textbook: { category: 'Books & Textbooks', subcategories: ['University Textbooks'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'], Language: ['English', 'Swedish'] } },
  kurs: { category: 'Books & Textbooks', subcategories: ['Course Literature'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'], Language: ['Swedish', 'English'] } },
  chair: { category: 'Furniture', subcategories: ['Seating', 'Study Desk & Chair'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'], Material: ['Wood', 'Metal', 'Fabric'] } },
  desk: { category: 'Furniture', subcategories: ['Desks & Tables'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'], Material: ['Wood', 'Metal'] } },
  table: { category: 'Furniture', subcategories: ['Desks & Tables'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'], Material: ['Wood', 'Metal', 'Glass'] } },
  sofa: { category: 'Furniture', subcategories: ['Living Room'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  shelf: { category: 'Furniture', subcategories: ['Storage & Shelving'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  ikea: { category: 'Furniture', subcategories: ['Student Room Furniture'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  lamp: { category: 'Household & Kitchen', subcategories: ['Lighting & Room Essentials'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  kettle: { category: 'Household & Kitchen', subcategories: ['Kitchen Appliances'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  kitchen: { category: 'Household & Kitchen', subcategories: ['Kitchenware'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  pan: { category: 'Household & Kitchen', subcategories: ['Cookware'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  plate: { category: 'Household & Kitchen', subcategories: ['Tableware'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  coffee: { category: 'Household & Kitchen', subcategories: ['Kitchen Appliances'], attributes: { Condition: ['Like New', 'Pre-owned', 'Used'] } },
  phone: { category: 'Electronics', subcategories: ['Smartphones', 'Mobile Accessories'], attributes: { Brand: ['Apple','Samsung','Google','OnePlus'], Condition: ['New','Like New','Refurbished','Pre-owned'], Storage: ['64GB','128GB','256GB','512GB'] } },
  iphone: { category: 'Electronics', subcategories: ['Smartphones'], attributes: { Brand: ['Apple'], Condition: ['Like New','Refurbished','Pre-owned'], Storage: ['64GB','128GB','256GB','512GB'] } },
  laptop: { category: 'Electronics', subcategories: ['Laptops','Computer Accessories'], attributes: { Brand: ['Apple','Dell','HP','Lenovo','ASUS'], Condition: ['Like New','Refurbished','Pre-owned'], RAM: ['8GB','16GB','32GB'] } },
  monitor: { category: 'Electronics', subcategories: ['Monitors & Accessories'], attributes: { Condition: ['Like New','Pre-owned','Used'] } },
  shoe: { category: 'Sustainable Fashion', subcategories: ['Footwear'], attributes: { Size: ['37','38','39','40','41','42','43','44','45'], Condition: ['New','Like New','Pre-owned'] } },
  shirt: { category: 'Sustainable Fashion', subcategories: ['Clothing'], attributes: { Size: ['XS','S','M','L','XL','XXL'], Condition: ['New','Like New','Pre-owned'] } },
  jacket: { category: 'Sustainable Fashion', subcategories: ['Outerwear'], attributes: { Size: ['XS','S','M','L','XL'], Condition: ['Like New','Pre-owned','Used'] } },
  hoodie: { category: 'Sustainable Fashion', subcategories: ['Hoodies & Sweaters'], attributes: { Size: ['XS','S','M','L','XL'], Condition: ['Like New','Pre-owned','Used'] } },
  skincare: { category: 'Skincare', subcategories: ['Face & Body Care'], attributes: { Condition: ['New'] } },
  soap: { category: 'Skincare', subcategories: ['Natural Care'], attributes: { Condition: ['New'] } },
  gadget: { category: 'Green Gadgets', subcategories: ['Energy Efficient'], attributes: { Condition: ['New','Like New','Pre-owned'] } },
  recycle: { category: 'Recycled Items', subcategories: ['Upcycled','Reclaimed'], attributes: { Material: ['Glass','Plastic','Metal','Wood'], Condition: ['Upcycled','Reclaimed'] } },
};

function analyzeTitle(title: string, chosenCategory?: string): { category: string; subcategories: string[]; attributes: Record<string, string[]>; tags: string[] } {
  const lower = title.toLowerCase();
  for (const [keyword, data] of Object.entries(CATEGORY_KEYWORDS)) {
    if (lower.includes(keyword)) {
      const cat = chosenCategory || data.category;
      const tags: string[] = [keyword, cat];
      Object.values(data.attributes).forEach(v => tags.push(...v.slice(0, 3)));
      return { ...data, category: cat, tags: [...new Set(tags)] };
    }
  }
  const cat = chosenCategory || 'Eco Home';
  const defaultAttrs = { Condition: ['Like New', 'Pre-owned', 'Used', 'Refurbished', 'New'] };
  return { category: cat, subcategories: [cat], attributes: defaultAttrs, tags: [cat.toLowerCase(), 'circular'] };
}

export default function AddProductForm() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [inventory, setInventory] = useState('1');
  const [weight, setWeight] = useState('0.5');
  const [images, setImages] = useState('');
  const [uploadedUrl, setUploadedUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [category, setCategory] = useState('');
  const [co2Saved, setCo2Saved] = useState("0");
  const [footprint, setFootprint] = useState("-");
  const [analysis, setAnalysis] = useState<any>(null);
  const [selectedAttrs, setSelectedAttrs] = useState<Record<string, string>>({ Condition: 'Pre-owned' });
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const handleSubmit = async () => {
    setSubmitError('');
    if (!name.trim()) { setSubmitError('Product name is required'); return; }
    if (!price || parseFloat(price) <= 0) { setSubmitError('Please enter a valid price in SEK (also sets suggested swap token value)'); return; }
    if (!inventory || parseInt(inventory) <= 0) { setSubmitError('Please enter inventory quantity'); return; }

    setSubmitting(true);
    try {
      const conditionMap: Record<string, string> = {
        'New': 'NEW',
        'Like New': 'LIKE_NEW',
        'Refurbished': 'REFURBISHED',
        'Pre-owned': 'PRE_OWNED',
        'Used': 'USED',
        'Upcycled': 'UP_CYCLED',
        'Reclaimed': 'RECLAIMED',
      };
      const finalCategory = category || analysis?.category || 'Eco Home';
      const body: Record<string, any> = {
        name,
        description: description || `${name} (${finalCategory})`,
        price: parseFloat(price),
        inventory: parseInt(inventory),
        category: finalCategory,
        imageUrl: uploadedUrl || images.split(',')[0]?.trim() || '',
        co2Saved: parseFloat(co2Saved) || 0,
      };
      if (weight && parseFloat(weight) > 0) body.weight = parseFloat(weight);
      if (selectedAttrs.Condition && conditionMap[selectedAttrs.Condition]) {
        body.condition = conditionMap[selectedAttrs.Condition];
      }
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok && res.status === 401) {
        setSubmitError('Your session expired. Please sign in again.');
        setSubmitting(false);
        return;
      }
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch {
        setSubmitError(`Server error (${res.status}). Please refresh and try again.`);
        setSubmitting(false);
        return;
      }
      if (data.success) {
        router.push('/dashboard/seller/products');
      } else {
        setSubmitError(data.message || 'Failed to create product');
      }
    } catch {
      setSubmitError('Failed to create product. Please try again.');
    }
    setSubmitting(false);
  };

  const handleAnalyze = () => {
    if (!name.trim()) return;
    setAnalyzing(true);
    setTimeout(() => {
      const result = analyzeTitle(name, category || undefined);
      setAnalysis(result);
      if (!category) setCategory(result.category);
      setAnalyzing(false);
      setStep(2);
    }, 250);
  };

  const formatName = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/([A-Z])/g, ' $1');

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-6">
          <Link href="/dashboard/seller/products" className="flex items-center text-sm text-gray-500 hover:text-gray-700"><ArrowLeft className="h-4 w-4 mr-1" /> Back to Products</Link>
        </div>

        <div className="flex items-center justify-center mb-8">
          {[1, 2, 3].map(s => (
            <div key={s} className="flex items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${step >= s ? 'bg-[#2D5F3F] text-white' : 'bg-gray-200 text-gray-500'}`}>{s}</div>
              {s < 3 && <div className={`w-16 h-0.5 ${step > s ? 'bg-[#2D5F3F]' : 'bg-gray-200'}`} />}
              {s === 1 && <span className="absolute mt-14 text-xs text-gray-500">Info</span>}
              {s === 2 && <span className="absolute mt-14 text-xs text-gray-500 ml-[-12px]">Category</span>}
              {s === 3 && <span className="absolute mt-14 text-xs text-gray-500 ml-[-12px]">Publish</span>}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 sm:p-8">
          {step === 1 && (
            <>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">Step 1: Item Details</h2>
              <p className="text-gray-500 mb-6 text-sm">List an item to sell or swap with EcoTokens.</p>
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Item Title *</label>
                  <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Calculus Textbook, IKEA Study Desk, Desk Lamp..." className="w-full" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Category</label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                          category === cat ? 'bg-[#2D5F3F] text-white shadow-sm' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-gray-400 mt-1">Pick a category or let Step 2 auto-suggest one from your title.</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                  <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Condition, edition/dimensions, or pickup notes..." />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Estimated Value (kr) *</label>
                    <Input value={price} onChange={e => setPrice(e.target.value)} type="number" placeholder="200" />
                    {price && Number(price) > 0 && (
                      <p className="text-[11px] text-[#2D5F3F] mt-1 font-medium">
                        ≈ {Math.round(Number(price) * 0.8)} EcoTokens in Swap Market
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Quantity</label>
                    <Input value={inventory} onChange={e => setInventory(e.target.value)} type="number" placeholder="1" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Weight — used for CO₂ &amp; shipping</label>
                  <WeightEstimationGuide onSelect={(w: string) => setWeight(w)} />
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-xs text-gray-500">or enter manually:</span>
                    <Input value={weight} onChange={e => setWeight(e.target.value)} type="number" step="0.1" placeholder="0.5" className="w-24" />
                    <span className="text-xs text-gray-400">kg</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Item Photo</label>
                  {uploadedUrl ? (
                    <div className="relative w-full h-48 rounded-xl overflow-hidden border mb-2">
                      <img src={uploadedUrl} alt="Product" className="w-full h-full object-cover" />
                      <button type="button" onClick={() => setUploadedUrl('')} className="absolute top-2 right-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600"><X className="w-4 h-4" /></button>
                    </div>
                  ) : uploadingImage ? (
                    <div className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-gray-300 rounded-xl bg-gray-50">
                      <span className="animate-spin text-2xl mb-2">⟳</span>
                      <p className="text-sm text-gray-500">Uploading photo...</p>
                    </div>
                  ) : (
                    <div
                      onClick={() => document.getElementById('product-image-input')?.click()}
                      className="flex flex-col items-center justify-center w-full h-44 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:bg-gray-50 transition-colors"
                    >
                      <ImageIcon className="w-10 h-10 text-gray-400 mb-2" />
                      <p className="text-sm text-gray-600 font-medium">Tap to take or upload a photo</p>
                      <p className="text-xs text-gray-400 mt-1">JPG, PNG, WEBP (auto-compressed on phone)</p>
                      <input
                        id="product-image-input"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 12 * 1024 * 1024) {
                            alert('Image too large. Max 12MB.');
                            return;
                          }
                          setUploadingImage(true);
                          try {
                            const img = await createImageBitmap(file);
                            const canvas = document.createElement('canvas');
                            const maxDim = 1600;
                            let w = img.width, h = img.height;
                            if (w > maxDim || h > maxDim) {
                              if (w > h) { h = h * maxDim / w; w = maxDim; }
                              else { w = w * maxDim / h; h = maxDim; }
                            }
                            canvas.width = w; canvas.height = h;
                            const ctx = canvas.getContext('2d')!;
                            ctx.drawImage(img, 0, 0, w, h);
                            const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/jpeg', 0.85));
                            img.close();

                            const formData = new FormData();
                            formData.append('file', blob, file.name.replace(/\.[^.]+$/, '.jpg'));
                            const res = await fetch('/api/upload', { method: 'POST', body: formData });
                            const data = await res.json().catch(() => null);
                            if (data?.url) {
                              setUploadedUrl(data.url);
                            } else {
                              alert(data?.error || 'Upload failed');
                            }
                          } catch (err: any) {
                            alert('Upload failed: ' + (err?.message || 'unknown error'));
                          }
                          setUploadingImage(false);
                        }}
                      />
                    </div>
                  )}
                  <p className="text-xs text-gray-400 mt-1">Or paste an image URL:</p>
                  <Input value={images} onChange={e => setImages(e.target.value)} placeholder="https://..." />
                </div>
                <div className="pt-2">
                  <button type="button" onClick={handleAnalyze} disabled={!name.trim() || analyzing} className="w-full py-3.5 rounded-xl bg-[#2D5F3F] text-white font-bold hover:bg-[#1a3a28] disabled:opacity-50 flex items-center justify-center gap-2">
                    {analyzing ? <><span className="animate-spin">⟳</span> Preparing...</> : <><Sparkles className="w-5 h-5" /> Continue to Category &amp; Condition →</>}
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 2 && analysis && (
            <>
              <div className="flex items-center gap-2 mb-2">
                <Sparkles className="w-5 h-5 text-[#2D5F3F]" />
                <h2 className="text-2xl font-bold text-gray-900">Confirm Category &amp; Condition</h2>
              </div>
              <p className="text-gray-500 mb-6 text-sm">Adjust the category or condition if needed.</p>
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Selected Category</label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                          category === cat ? 'bg-[#2D5F3F] text-white shadow-sm' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-5">
                  {Object.keys(analysis.attributes || {}).map(attrName => {
                    const vals = (analysis.attributes as any)[attrName] || [];
                    return (
                      <div key={attrName}>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{formatName(attrName)}</label>
                        <div className="flex flex-wrap gap-2">
                          {vals.map((v: string) => (
                            <button type="button" key={v} onClick={() => setSelectedAttrs({...selectedAttrs, [attrName]: v})}
                              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${selectedAttrs[attrName] === v ? 'bg-[#2D5F3F] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>{v}</button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex gap-3 pt-4">
                  <button type="button" onClick={() => setStep(1)} className="flex-1 py-3 rounded-xl border border-gray-200 text-gray-600 font-medium hover:bg-gray-50"><ChevronLeft className="w-4 h-4 inline mr-1" /> Back</button>
                  <button type="button" onClick={() => setStep(3)} className="flex-1 py-3 rounded-xl bg-[#2D5F3F] text-white font-bold hover:bg-[#1a3a28]">Continue <ChevronRight className="w-4 h-4 inline ml-1" /></button>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="flex items-center gap-2 mb-2">
                <Check className="w-5 h-5 text-green-600" />
                <h2 className="text-2xl font-bold text-gray-900">Review &amp; Publish</h2>
              </div>
              <p className="text-gray-500 mb-6 text-sm">Confirm your listing before publishing to the marketplace &amp; Swap Market.</p>

              <div className="space-y-3 bg-gray-50 rounded-xl p-5 text-sm">
                <div className="flex justify-between"><span className="text-gray-500">Title</span><span className="font-medium text-gray-900">{name}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Price / Swap Value</span><span className="font-medium text-gray-900">{price} kr (≈ {Math.round(Number(price || 0) * 0.8)} EcoTokens)</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Category</span><span className="font-medium text-gray-900">{category || analysis?.category}</span></div>
                {Object.entries(selectedAttrs).map(([k, v]) => (
                  <div key={k} className="flex justify-between"><span className="text-gray-500">{formatName(k)}</span><span className="font-medium text-gray-900">{v}</span></div>
                ))}
                <div className="flex justify-between"><span className="text-gray-500">Quantity</span><span className="font-medium text-gray-900">{inventory}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Weight</span><span className="font-medium text-gray-900">{weight} kg</span></div>
              </div>

              <div className="mt-6 bg-green-50 rounded-xl p-5 border border-green-200">
                <h3 className="font-bold text-green-800 mb-3 flex items-center gap-2"><Leaf className="w-5 h-5" /> Carbon Impact</h3>
                <AutoCarbonCalculator
                  category={category || analysis?.category || 'Eco Home'}
                  name={name}
                  weight={weight}
                  onCalculationComplete={(fp, co2) => { setFootprint(fp); setCo2Saved(co2); }}
                />
                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div className="bg-white rounded-xl p-3 text-center">
                    <p className="text-xs text-gray-500">New Footprint</p>
                    <p className="text-lg font-bold text-gray-900">{footprint}</p>
                  </div>
                  <div className="bg-white rounded-xl p-3 text-center">
                    <p className="text-xs text-gray-500">CO₂ Saved (Reused)</p>
                    <p className="text-lg font-bold text-green-600">{parseFloat(co2Saved) > 0 ? `${co2Saved} kg` : '—'}</p>
                  </div>
                </div>
              </div>

              {submitError && (
                <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                  {submitError}
                </div>
              )}
              <div className="flex gap-3 pt-6">
                <button type="button" onClick={() => setStep(2)} className="flex-1 py-3 rounded-xl border border-gray-200 text-gray-600 font-medium hover:bg-gray-50"><ChevronLeft className="w-4 h-4 inline mr-1" /> Back</button>
                <button type="button" onClick={handleSubmit} disabled={submitting} className="flex-1 py-3 rounded-xl bg-[#2D5F3F] text-white font-bold hover:bg-[#1a3a28] disabled:opacity-50 flex items-center justify-center gap-2">
                  {submitting ? <span className="animate-spin">⟳</span> : <Zap className="w-4 h-4" />}
                  {submitting ? 'Publishing...' : 'Publish Listing'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
