import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { FiPlus, FiEdit2, FiTrash2, FiCheck, FiX, FiSearch, FiArrowLeft } from 'react-icons/fi';
import { MdOutlineHome } from 'react-icons/md';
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

export default function ManageCategories() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [categories, setCategories] = useState<string[]>([]);
  const [newCat, setNewCat] = useState('');
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [pendingProducts, setPendingProducts] = useState<any[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [categoryImages, setCategoryImages] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageTargetRef = useRef<string | null>(null);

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

  const pickImage = (cat: string) => {
    imageTargetRef.current = cat;
    fileInputRef.current?.click();
  };

  const removeImage = (cat: string) => {
    const next = { ...categoryImages };
    delete next[cat];
    saveCategoryImages(next);
  };

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const cat = imageTargetRef.current;
    e.target.value = '';
    if (!file || !cat) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 480);
      saveCategoryImages({ ...categoryImages, [cat]: dataUrl });
    } catch (err) {
      console.warn('⚠️ Failed to load category image:', err);
    }
  };

  const add = () => {
    const c = newCat.trim();
    if (c && !categories.includes(c)) {
      save([...categories, c]);
      logCategoryManaged('added', c);
      setNewCat('');
    }
  };

  const update = () => {
    const oldName = categories[editIndex!];
    const newName = editText.trim();
    const list = [...categories];
    list[editIndex!] = newName;
    save(list);
    logCategoryManaged('edited', newName);

    if (oldName !== newName && categoryImages[oldName]) {
      const next = { ...categoryImages, [newName]: categoryImages[oldName] };
      delete next[oldName];
      saveCategoryImages(next);
    }

    if (oldName !== newName && user?.uid) {
      const updatedProducts = products.map((p) => ({
        ...p,
        category: renameProductCategory(p.category, oldName, newName),
      }));
      persistProducts(updatedProducts, true).catch((err) => {
        console.warn('⚠️ Failed to rename category on products:', err);
      });
    }

    setEditIndex(null);
    setEditText('');
  };

  const remove = (i: number) => {
    const removedCat = categories[i];
    const list = categories.filter((_, idx) => idx !== i);
    save(list);
    logCategoryManaged('deleted', removedCat);
    if (categoryImages[removedCat]) removeImage(removedCat);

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

  return (
    <div className="min-h-screen bg-white overflow-auto flex flex-col">
      <div className="sticky top-0 h-[40px] bg-black z-50"></div>
      <header className="hidden lg:flex lg:sticky lg:top-0 lg:z-40 h-20 items-center px-7 bg-white border-b border-[#e5eaf2]">
        <h1 className="text-[22px] font-bold text-[#18243a] tracking-[-0.03em]">Categories</h1>
      </header>
      {/* Header */}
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

      {/* Content */}
      <div className="flex-1 overflow-auto">
        <div className="p-6 max-w-2xl mx-auto w-full lg:max-w-[1320px] lg:p-7 lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-6 lg:items-start">
          {/* Add new category section */}
          <div className="mb-8 lg:mb-0 lg:p-6 lg:rounded-2xl lg:bg-[linear-gradient(135deg,#142542_0%,#1d355c_65%,#284978_100%)] lg:shadow-xl">
            <label className="block text-sm font-semibold text-gray-700 mb-3 lg:text-white lg:text-[17px] lg:tracking-[-0.02em]">Add New Category</label>
            <div className="flex gap-2">
              <input
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
                placeholder="Enter category name..."
                className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <button
                type="button"
                onClick={add}
                className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
              >
                <FiPlus size={18} />
                Add
              </button>
            </div>
          </div>

          {/* Categories list section */}
          <div className="lg:bg-white lg:border lg:border-[#e1e6ed] lg:rounded-xl lg:overflow-hidden">
            <h2 className="text-sm font-semibold text-gray-700 mb-4 lg:mb-0 lg:px-5 lg:py-3 lg:border-b lg:border-[#e1e6ed] lg:bg-[#f8fafc] lg:text-[10px] lg:font-bold lg:uppercase lg:tracking-[.1em] lg:text-[#78869a] lg:empty:hidden">
              {categories.length > 0 && `${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}`}
            </h2>
            {categories.length === 0 ? (
              <div className="text-center py-12">
                <div className="text-gray-400 mb-2 text-4xl">📁</div>
                <p className="text-gray-500 font-medium">No categories yet</p>
                <p className="text-gray-400 text-sm">Add your first category above</p>
              </div>
            ) : (
              <DragDropContext onDragEnd={handleDragEnd}>
                <Droppable droppableId="category-list">
                  {(provided) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className="space-y-2.5 lg:space-y-0"
                    >
                      {categories.map((cat, i) => (
                        <Draggable key={cat} draggableId={cat} index={i}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              className={`flex items-center justify-between px-4 py-3 rounded-lg border transition-all lg:px-5 lg:py-3.5 lg:rounded-none lg:border-x-0 lg:border-t-0 lg:last:border-b-0 ${
                                snapshot.isDragging
                                  ? 'bg-blue-50 border-blue-300 shadow-lg'
                                  : 'bg-white border-gray-200 hover:border-gray-300 shadow-sm hover:shadow-md lg:shadow-none lg:hover:shadow-none lg:hover:bg-[#f8faff]'
                              }`}
                            >
                              <div
                                className="flex items-center gap-3 flex-grow min-w-0 cursor-pointer"
                                onClick={() => !editIndex && setSelectedCategory(cat)}
                              >
                                <span
                                  {...provided.dragHandleProps}
                                  onClick={(e) => e.stopPropagation()}
                                  className="cursor-move text-gray-400 hover:text-gray-600 shrink-0 text-lg transition-colors"
                                  title="Drag to reorder"
                                >
                                  ☰
                                </span>
                                {editIndex === i ? (
                                  <input
                                    value={editText}
                                    onChange={(e) => setEditText(e.target.value)}
                                    className="flex-1 min-w-0 px-3 py-1.5 border border-blue-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    autoFocus
                                  />
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        pickImage(cat);
                                      }}
                                      className="relative w-12 h-12 lg:w-14 lg:h-14 shrink-0 rounded-xl overflow-hidden border border-black/5 shadow-sm"
                                      style={categoryImages[cat] ? undefined : { background: `linear-gradient(135deg, hsl(${categoryHue(cat)} 65% 58%), hsl(${categoryHue(cat)} 60% 36%))` }}
                                      title={categoryImages[cat] ? 'Change photo' : 'Add photo'}
                                      aria-label={`${categoryImages[cat] ? 'Change' : 'Add'} photo for ${cat}`}
                                    >
                                      {categoryImages[cat] ? (
                                        <img src={categoryImages[cat]} alt="" className="w-full h-full object-cover" />
                                      ) : (
                                        <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-white">
                                          {cat.charAt(0).toUpperCase()}
                                        </span>
                                      )}
                                    </button>
                                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                                      <span className="truncate text-sm text-gray-900 font-medium lg:text-[15px] lg:font-semibold">{cat}</span>
                                      <span className="flex gap-3 text-xs font-medium">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            pickImage(cat);
                                          }}
                                          className="text-blue-600 hover:underline"
                                        >
                                          {categoryImages[cat] ? 'Change photo' : 'Add photo'}
                                        </button>
                                        {categoryImages[cat] && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              removeImage(cat);
                                            }}
                                            className="text-gray-500 hover:text-red-600 hover:underline"
                                          >
                                            Remove photo
                                          </button>
                                        )}
                                      </span>
                                    </div>
                                  </>
                                )}
                              </div>

                              <div className="flex gap-1.5 shrink-0 ml-3">
                                {editIndex === i ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={update}
                                      className="p-1.5 bg-green-50 text-green-600 hover:bg-green-100 rounded-lg transition-colors"
                                      title="Save"
                                    >
                                      <FiCheck size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditIndex(null)}
                                      className="p-1.5 bg-gray-100 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors"
                                      title="Cancel"
                                    >
                                      <FiX size={16} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditIndex(i);
                                        setEditText(cat);
                                      }}
                                      className="p-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                                      title="Edit category"
                                    >
                                      <FiEdit2 size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteConfirm(i)}
                                      className="p-1.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                                      title="Delete category"
                                    >
                                      <FiTrash2 size={16} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </DragDropContext>
            )}
          </div>
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageFile} />

      {/* Delete Confirmation Modal */}
      {deleteConfirm !== null && (
        <div className="fixed inset-0 bg-black/50 z-[70] flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-lg p-6 max-w-sm mx-4">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Delete Category?</h3>
            <p className="text-gray-600 text-sm mb-6">
              Are you sure you want to delete "<strong>{categories[deleteConfirm]}</strong>"? This action cannot be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium text-sm transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  remove(deleteConfirm);
                  setDeleteConfirm(null);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium text-sm transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Category Detail Modal */}
      {selectedCategory && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-end lg:items-center lg:justify-center">
          <div className="bg-white w-full rounded-t-2xl h-[90vh] flex flex-col lg:h-[80vh] lg:max-w-2xl lg:rounded-2xl">
            {/* Detail Header */}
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

            {/* Search */}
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

            {/* Product List */}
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
      )}
    </div>
  );
}
