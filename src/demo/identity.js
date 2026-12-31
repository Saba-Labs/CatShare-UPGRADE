// Included only by the independent visitor build.
export const uid='00000000-0000-4000-8000-000000000001';
export const user={id:uid,uid,displayName:'Aurora Boutique',email:'visitor@example.invalid',emailVerified:true,isAnonymous:false};
export const status=visitorStatus=>parent.postMessage({visitorStatus},location.origin);
const logout=async()=>parent.postMessage({exitVisitor:true},location.origin);
const auth={user,loading:false,error:null,supabaseData:null,supabaseDataLoading:false,
  refreshSupabaseData:async()=>null,logout,deleteAccount:async()=>{throw Error('Only available with a real account.')},clearError(){}};
const plan={isPro:true,isPaidPro:true,isTrialActive:false,trialEndsAt:null,trialDays:14,loading:false,refresh:async()=>{},subscription:null};
export const useAuth=()=>auth,useSubscription=()=>plan;
export const CATALOGUE_LOCAL_IMAGES_READY_EVENT='catalogue-local-images-ready';
export const computeSyncPercentFromDetail=()=>0,applyUserSettingsFromCloud=()=>{};
export const AuthProvider=({children})=>children,SubscriptionProvider=AuthProvider,SyncProvider=AuthProvider;
const sync={isSyncing:false,syncProgressPercent:0,syncStatusDetail:null,syncError:null,isStrictMode:()=>false,
  syncProductsToCloud:async(products,deletedProducts)=>({products,deletedProducts}),
  refreshFromCloud:async()=>null};
export const useSync=()=>sync;
