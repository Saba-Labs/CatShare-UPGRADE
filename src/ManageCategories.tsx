import {useCategoryCovers} from './hooks/useCategoryCovers';
import {changeCover,coverFor} from './utils/categoryCovers';
import {uploadProductImageToR2} from './services/r2Upload';
import {useSubscription} from './context/SubscriptionContext';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { FiPlus, FiEdit2, FiTrash2, FiX, FiSearch, FiArrowLeft } from 'react-icons/fi';
import { MdOutlineHome } from 'react-icons/md';
import PopupLayer from './components/PopupLayer';
import { useAuth } from './context/AuthContext';
import { syncCategories, syncProducts } from './services/supabaseSync';
import { logCategoryManaged } from './config/analyticsEvents';
import { readProductsWithLegacyFallback, safeSetProductsCache, safeSetInStorage, safeGetFromStorage, getStorageKey } from './utils/safeStorage';
import { readCategoriesList, persistCategoriesList } from './utils/categoriesStorage';
import { productImageDisplayUrl } from './utils/imageUrl';
import { recordBulkProductHistory } from './utils/productHistory';
import {
  normalizeProductCategories,
  productHasCategory,
  toggleProductCategory as toggleCategoryOnProduct,
  removeProductCategory,
  renameProductCategory,
} from './utils/productCategoryUtils';

type FormState = { mode: 'add' } | { mode: 'edit'; index: number } | null;

function resizeImageToDataUrl(file: File, maxSize: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image could not be read'));
    };
    img.src = url;
  });
}

function categoryHue(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
}

function initialTileStyle(name: string) {
  const hue = categoryHue(name || 'new');
  return { background: `linear-gradient(135deg, hsl(${hue} 65% 58%), hsl(${hue} 60% 36%))` };
}

export default function ManageCategories() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [categories, setCategories] = useState<string[]>([]);
  const [form, setForm] = useState<FormState>(null);
  const [draftName, setDraftName] = useState('');
  const [draftImage, setDraftImage] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [pendingProducts, setPendingProducts] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [categoryImages, setCategoryImages] = useState<Record<string, string>>({});
  const {isPro,loading:planLoading}=useSubscription();
  const preference=user?.uid?localStorage.getItem('offlineSyncChoice::'+user.uid):null;
  const syncPhotos=!!user?.uid&&isPro&&(!preference||preference==='sync');
  const [working,setWorking]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const photos=useCategoryCovers(syncPhotos?user?.uid:undefined,!!form||deleteConfirm!==null);
  const cover=(cat:string)=>syncPhotos?coverFor(photos.covers,cat):categoryImages[cat];
  const oldPhoto=form?.mode==='edit'?categoryImages[categories[form.index]]:undefined;
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCategories(readCategoriesList(user?.uid ?? null));
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    setCategoryImages(safeGetFromStorage<Record<string, string>>(getStorageKey('categoryImages', user.uid), {}));
  }, [user?.uid]);

  const persistProducts = async (updatedProducts: any[], trackHistory = false) => {
    if (!user?.uid) return;
    const normalizedProducts = updatedProducts.map((p) => ({
      ...p,
      category: normalizeProductCategories(p.category),
    }));
    safeSetProductsCache(user.uid, normalizedProducts);
    safeSetInStorage(getStorageKey('products', user.uid), normalizedProducts);
    if (trackHistory) recordBulkProductHistory(user.uid, products, normalizedProducts);
    await syncProducts(user.uid, normalizedProducts, { skipImageUrlAssertion: true });
    setProducts(normalizedProducts);
    return normalizedProducts;
  };

  useEffect(() => {
    if (!user?.uid) return;
    const stored = readProductsWithLegacyFallback(user.uid);
    const allowed = new Set(readCategoriesList(user.uid));
    let changed = false;
    const cleaned = stored.map((p) => {
      const normalized = normalizeProductCategories(p.category);
      const filtered =
        allowed.size > 0 ? normalized.filter((c) => allowed.has(c)) : normalized;
      if (filtered.length !== normalized.length) changed = true;
      return { ...p, category: filtered };
    });
    setProducts(cleaned);
    if (changed) {
      persistProducts(cleaned).catch((err) => {
        console.warn('⚠️ Failed to prune orphan categories from products:', err);
      });
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!form||working) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeForm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form,working]);

  const save = (list: string[]) => {
    setCategories(list);
    persistCategoriesList(user?.uid ?? null, list);

    if (user?.uid) {
      const categoriesForSync = list.map((cat) => ({
        id: cat,
        name: cat,
      }));

      syncCategories(user.uid, categoriesForSync).catch((err) => {
        console.warn('⚠️ Failed to sync categories to Supabase:', err);
      });
    }
  };

  const saveCategoryImages = (next: Record<string, string>) => {
    setCategoryImages(next);
    if (user?.uid) safeSetInStorage(getStorageKey('categoryImages', user.uid), next);
  };

  const openAdd = () => {
    setPhotoError('');setDraftName('');
    setDraftImage(null);
    setForm({ mode: 'add' });
  };

  const openEdit = (index: number) => {
    const cat = categories[index];
    setPhotoError('');setDraftName(cat);
    setDraftImage(cover(cat) ?? null);
    setForm({ mode: 'edit', index });
  };

  const closeForm = () => {if(!working)setForm(null)};

  const trimmedName = draftName.trim();
  const isDuplicate =
    trimmedName !== '' &&
    categories.some((c, i) => c === trimmedName && !(form?.mode === 'edit' && form.index === i));
  const canSave = !working&&!planLoading&&trimmedName !== '' && !isDuplicate;

  const handleDraftFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file||working) return;
    setWorking(true);setPhotoError('');
    try {
      setDraftImage(await resizeImageToDataUrl(file, 480));
    } catch (err) {
      setPhotoError('Unable to read photo. Choose another image.');
    }finally{setWorking(false)}
  };

  async function saveCover(before:string,after:string,image:string|null){
    if(!syncPhotos){
      const next={...categoryImages};
      delete next[before];
      if(image&&after)next[after]=image;
      saveCategoryImages(next);
      return;
    }
    const previous=coverFor(photos.cloud,before);
    if(!image&&!cover(before)&&!previous&&!cover(after)){
      if(before&&before!==after&&!photos.ready)throw Error('Sync photos before renaming or deleting this category.');
      return;
    }
    if(before===after&&previous===image)return;
    if(!photos.ready)throw Error('Photos are still loading. Close and reopen the category after syncing.');
    let url=image;
    if(image?.startsWith('data:')){
      const result=await uploadProductImageToR2({productId:'category_'+crypto.randomUUID(),dataUrl:image});
      url=result.url;
      setDraftImage(url);
    }
    if(url&&!url.startsWith('https://'))throw Error('Invalid photo URL. Choose another photo.');
    await photos.write(changeCover(photos.cloud,before,after,url));
    // Leave legacy copies intact. A different browser may have a different photo.
  }

  const saveForm = async () => {
    if (!form || !canSave) return;

    setWorking(true);setPhotoError('');
    try{await saveCover(form.mode==='edit'?categories[form.index]:'',trimmedName,draftImage)}
    catch(e){setPhotoError((e as Error).message);return}
    finally{setWorking(false)}
    if (form.mode === 'add') {
      save([...categories, trimmedName]);
      logCategoryManaged('added', trimmedName);

      closeForm();
      return;
    }

    const oldName = categories[form.index];
    if(oldName===trimmedName){setForm(null);return}
    const list = [...categories];
    list[form.index] = trimmedName;
    save(list);
    logCategoryManaged('edited', trimmedName);

    if (oldName !== trimmedName && user?.uid) {
      const updatedProducts = products.map((p) => ({
        ...p,
        category: renameProductCategory(p.category, oldName, trimmedName),
      }));
      persistProducts(updatedProducts, true).catch((err) => {
        console.warn('⚠️ Failed to rename category on products:', err);
      });
    }

    closeForm();
  };

  const remove = async (i: number) => {
    const removedCat = categories[i];
    setWorking(true);setPhotoError('');
    try{await saveCover(removedCat,'',null)}
    catch(e){setPhotoError((e as Error).message);return}
    finally{setWorking(false)}
    setDeleteConfirm(null);
    const list = categories.filter((_, idx) => idx !== i);
    save(list);
    logCategoryManaged('deleted', removedCat);

    if (user?.uid) {
      const updatedProducts = products.map((p) => ({
        ...p,
        category: removeProductCategory(p.category, removedCat),
      }));
      persistProducts(updatedProducts, true).catch((err) => {
        console.warn('⚠️ Failed to remove category from products:', err);
      });
    }
  };

  const handleDragEnd = (result: any) => {
    if (!result.destination) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, moved);
    save(reordered);
  };

  const toggleProductCategory = (productId: string, categoryName: string) => {
    const basedOnProducts = pendingProducts.length > 0 ? pendingProducts : products;
    const updatedProducts = basedOnProducts.map((p) => {
      if (p.id === productId) {
        return {
          ...p,
          category: toggleCategoryOnProduct(p.category, categoryName),
        };
      }
      return p;
    });
    setPendingProducts(updatedProducts);
  };

  const saveChanges = async () => {
    if (!user?.uid || pendingProducts.length === 0) return;

    setIsSaving(true);
    try {
      await persistProducts(pendingProducts, true);
      setPendingProducts([]);
      setSelectedCategory(null);
    } catch (err) {
      console.warn('⚠️ Failed to save products:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const isProductInCategory = (product: any, categoryName: string) => {
    return productHasCategory(product, categoryName);
  };

  const countProducts = (cat: string) => products.filter((p) => productHasCategory(p, cat)).length;

  const formIsEdit = form?.mode === 'edit';

  return (
    <div className="min-h-screen bg-[#f5f7fb] overflow-auto flex flex-col">
      <div className="sticky top-0 h-[40px] bg-black z-50"></div>
      <header className="hidden lg:flex lg:sticky lg:top-0 lg:z-40 h-20 items-center justify-between px-8 bg-white border-b border-[#e5eaf2]">
        <div>
          <h1 className="text-[22px] font-bold text-[#18243a] tracking-[-0.03em]">Categories</h1>
          <p className="text-xs text-[#78869a]">
            {categories.length} {categories.length === 1 ? 'category' : 'categories'} · {products.length} {products.length === 1 ? 'product' : 'products'}
          </p>
        </div>
        <button
          type="button"
          disabled={planLoading||(syncPhotos&&!photos.ready&&!photos.error)} onClick={openAdd}
          className="bg-[#18243a] hover:bg-[#223357] text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2"
        >
          <FiPlus size={18} />
          New category
        </button>
      </header>
      <header className="sticky top-[40px] z-40 bg-white border-b border-gray-200 h-14 flex items-center gap-3 px-4 relative lg:hidden">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="relative w-8 h-8 shrink-0 flex items-center justify-center text-gray-700 hover:bg-gray-100 rounded-md transition"
          aria-label="Go back"
          title="Go back"
        >
          <FiArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold flex-1 text-center truncate whitespace-nowrap">Categories</h1>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="w-8 h-8 flex items-center justify-center rounded-md text-gray-600 hover:text-blue-600 hover:bg-gray-100 transition"
          title="Go to Home"
        >
          <MdOutlineHome size={24} />
        </button>
      </header>

      <div className="flex-1 overflow-auto">
        <div className="w-full max-w-[1200px] mx-auto px-4 py-5 lg:px-8 lg:py-8">
          {photos.error&&<p role="alert">{photos.error} <button className="text-blue-600" onClick={photos.retry}>Retry</button></p>}
          <div className="flex items-center justify-between gap-3 mb-4">
            <p className="text-sm font-medium text-gray-600 lg:text-[#78869a] lg:text-xs lg:uppercase lg:tracking-[.1em] lg:font-bold">
              {categories.length > 0 && `${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}`}
            </p>
            <button
              type="button"
              disabled={planLoading||(syncPhotos&&!photos.ready&&!photos.error)} onClick={openAdd}
              className="lg:hidden bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
            >
              <FiPlus size={18} />
              Add
            </button>
          </div>

          {categories.length === 0 ? (
            <div className="text-center py-20 bg-white border border-dashed border-gray-300 rounded-2xl">
              <div className="text-gray-400 mb-2 text-4xl">📁</div>
              <p className="text-gray-700 font-semibold">No categories yet</p>
              <p className="text-gray-500 text-sm mb-5">Create categories to organise your products</p>
              <button
                type="button"
                disabled={planLoading||(syncPhotos&&!photos.ready&&!photos.error)} onClick={openAdd}
                className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2"
              >
                <FiPlus size={18} />
                Create first category
              </button>
            </div>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="category-list">
                {(provided) => (
                  <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-3">
                    {categories.map((cat, i) => {
                      const count = countProducts(cat);
                      const hasPhoto = Boolean(cover(cat));
                      return (
                        <Draggable key={cat} draggableId={cat} index={i}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              className={`flex items-center gap-3 px-4 py-3 rounded-xl border bg-white transition-all lg:px-5 lg:py-3.5 ${
                                snapshot.isDragging
                                  ? 'border-blue-300 shadow-lg'
                                  : 'border-gray-200 shadow-sm hover:shadow-md hover:border-gray-300'
                              }`}
                            >
                              <span
                                {...provided.dragHandleProps}
                                className="cursor-move text-gray-400 hover:text-gray-600 shrink-0 text-lg transition-colors"
                                title="Drag to reorder"
                              >
                                ☰
                              </span>
                              <button
                                type="button"
                                disabled={planLoading||(syncPhotos&&!photos.ready&&!photos.error)} onClick={() => openEdit(i)}
                                className="relative w-14 h-14 lg:w-16 lg:h-16 shrink-0 rounded-xl overflow-hidden border border-black/5 shadow-sm"
                                style={hasPhoto ? undefined : initialTileStyle(cat)}
                                title="Edit category and photo"
                                aria-label={`Edit ${cat}`}
                              >
                                {hasPhoto ? (
                                  <img src={cover(cat)} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-white">
                                    {cat.charAt(0).toUpperCase()}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedCategory(cat)}
                                className="flex-1 min-w-0 text-left"
                              >
                                <span className="block truncate text-sm lg:text-[15px] font-semibold text-gray-900">{cat}</span>
                                <span className="block text-xs text-gray-500 mt-0.5">
                                  {count} {count === 1 ? 'product' : 'products'}
                                  {' · '}
                                  {hasPhoto ? syncPhotos && !coverFor(photos.cloud,cat) ? 'Device photo · Edit to sync' : 'Photo added' : 'No photo'}
                                </span>
                              </button>
                              <div className="flex gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={planLoading||(syncPhotos&&!photos.ready&&!photos.error)} onClick={() => openEdit(i)}
                                  className="p-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                                  title="Edit category"
                                  aria-label={`Edit ${cat}`}
                                >
                                  <FiEdit2 size={16} />
                                </button>
                                <button
                                  type="button"
                                  disabled={planLoading||(syncPhotos&&!photos.ready&&!photos.error)} onClick={() => {setPhotoError('');setDeleteConfirm(i)}}
                                  className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                                  title="Delete category"
                                  aria-label={`Delete ${cat}`}
                                >
                                  <FiTrash2 size={16} />
                                </button>
                              </div>
                            </div>
                          )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          )}
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleDraftFile} />

      {/* Add / Edit Category Modal */}
      {form && (
        <PopupLayer>
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 backdrop-blur-sm lg:items-center"
          onClick={closeForm}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={formIsEdit ? 'Edit category' : 'New category'}
            className="bg-white w-full rounded-t-2xl lg:rounded-2xl lg:max-w-md shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">{formIsEdit ? 'Edit category' : 'New category'}</h3>
              <button
                type="button"
                onClick={closeForm}
                className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors"
                aria-label="Close"
              >
                <FiX size={20} />
              </button>
            </div>

            <fieldset disabled={working} className="p-6 space-y-6 min-w-0">
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="group relative w-28 h-28 shrink-0 rounded-2xl overflow-hidden border border-black/5 shadow-sm"
                  style={draftImage ? undefined : initialTileStyle(trimmedName)}
                  aria-label={draftImage ? 'Replace photo' : 'Upload photo'}
                >
                  {draftImage ? (
                    <img src={draftImage} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="absolute inset-0 flex items-center justify-center text-4xl font-bold text-white">
                      {trimmedName ? trimmedName.charAt(0).toUpperCase() : <FiPlus size={32} />}
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-xs font-medium py-1.5 text-center opacity-0 group-hover:opacity-100 transition-opacity">
                    {draftImage ? 'Replace' : 'Upload'}
                  </span>
                </button>
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-sm font-semibold text-gray-900">Category photo</p>
                  <p className="text-xs text-gray-500 leading-relaxed">
                    {syncPhotos?'Save to sync this cover across devices.':'Saved on this device.'}
                  </p>
                  <div className="flex gap-4 text-xs font-medium pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-blue-600 hover:underline"
                    >
                      {draftImage ? 'Replace photo' : 'Upload photo'}
                    </button>
                    {syncPhotos&&oldPhoto&&oldPhoto!==draftImage&&<button type="button" className="text-blue-600" onClick={()=>setDraftImage(oldPhoto)}>Use device photo</button>}
                    {draftImage && (
                      <button
                        type="button"
                        onClick={() => setDraftImage(null)}
                        className="text-gray-500 hover:text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="category-name" className="block text-sm font-semibold text-gray-900 mb-1.5">
                  Category name
                </label>
                <input
                  id="category-name"
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveForm()}
                  placeholder="e.g. T-shirts"
                  className={`w-full px-4 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                    isDuplicate ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
                {isDuplicate && (
                  <p className="mt-1.5 text-xs text-red-600">A category with this name already exists.</p>
                )}
              </div>
              {photoError&&<p role="alert" className="text-sm text-red-600">{photoError}</p>}
            </fieldset>
            <div className="flex justify-end gap-3 px-6 py-4 bg-gray-50 border-t border-gray-200">
              <button
                type="button"
                onClick={closeForm}
                className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-white font-medium text-sm transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveForm}
                disabled={!canSave}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-medium text-sm transition-colors"
              >
                {working?'Please wait…':formIsEdit ? 'Save changes' : 'Create category'}
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm !== null && (
        <PopupLayer>
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-lg p-6 max-w-sm mx-4">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Delete Category?</h3>
            <p className="text-gray-600 text-sm mb-6">
              Are you sure you want to delete "<strong>{categories[deleteConfirm]}</strong>"? This action cannot be undone.
            </p>
            {photoError&&<p role="alert" className="text-sm text-red-600">{photoError}</p>}
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                disabled={working} onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium text-sm transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={working||planLoading} onClick={() => void remove(deleteConfirm)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium text-sm transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}

      {/* Category Detail Modal */}
      {selectedCategory && (
        <PopupLayer>
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 backdrop-blur-sm lg:items-center">
          <div className="bg-white w-full rounded-t-2xl h-[90vh] flex flex-col lg:h-[80vh] lg:max-w-2xl lg:rounded-2xl shadow-lg">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between z-40">
              <h2 className="text-xl font-bold text-gray-900">{selectedCategory}</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={saveChanges}
                  disabled={isSaving || pendingProducts.length === 0}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed"
                  title="Save changes"
                >
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
                <button
                  onClick={() => {
                    setPendingProducts([]);
                    setSelectedCategory(null);
                  }}
                  disabled={isSaving}
                  className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50"
                  title="Close"
                >
                  <FiX size={20} />
                </button>
              </div>
            </div>

            <div className="px-4 py-3 border-b border-gray-200">
              <div className="relative">
                <FiSearch className="absolute left-3 top-3 text-gray-400" size={18} />
                <input
                  type="text"
                  placeholder="Search products..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              {(() => {
                const displayProducts = pendingProducts.length > 0 ? pendingProducts : products;
                const filtered = displayProducts.filter((p) =>
                  (p.name || '').toLowerCase().includes(searchTerm.toLowerCase())
                );

                if (filtered.length === 0) {
                  return (
                    <div className="flex items-center justify-center h-full text-gray-500">
                      <p>{searchTerm ? 'No products found' : 'No products yet'}</p>
                    </div>
                  );
                }

                return (
                  <div className="divide-y">
                    {filtered.map((product) => {
                      const imageSrc = product.image || product.imageUrl;
                      const displaySrc = imageSrc
                        ? productImageDisplayUrl(imageSrc, product.imageVersion)
                        : "";
                      return (
                        <div
                          key={product.id}
                          onClick={() => toggleProductCategory(product.id, selectedCategory)}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isProductInCategory(product, selectedCategory)}
                            onChange={() => toggleProductCategory(product.id, selectedCategory)}
                            className="w-4 h-4 text-blue-600 border-gray-300 rounded cursor-pointer"
                          />
                          <div className="w-12 h-12 rounded border border-gray-300 bg-gray-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                            {displaySrc ? (
                              <img key={displaySrc} src={displaySrc} alt={product.name} className="w-full h-full object-cover" loading="lazy" />
                            ) : (
                              <span className="text-[9px] text-gray-400">No img</span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">
                              {product.name || 'Unnamed'}
                            </p>
                            {product.subtitle && (
                              <p className="text-xs text-gray-500 truncate">
                                {product.subtitle}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
        </PopupLayer>
      )}
    </div>
  );
}
