import React from "react";
import ReactDOM from "react-dom/client";
import {activeBusiness,businessStage,mountSeller,selector} from "./ownership/sellerScope.mjs";
import "./index.css";
import { Capacitor } from "@capacitor/core";
import { GoogleAuth } from "@codetrix-studio/capacitor-google-auth";

class ErrorBoundary extends React.Component<{children: React.ReactNode}, {error: string | null}> {
  constructor(props: any) {
    super(props);
    this.state = { error: null };
  }
  componentDidCatch(error: Error) {
    console.error("APP CRASH:", error.message, error.stack);
    this.setState({ error: `${error.message}\n\nOpen DevTools (F12) → Console for details.` });
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{padding: 20, color: '#b91c1c', background: 'white', fontSize: 14, maxWidth: 480, margin: '40px auto', lineHeight: 1.5}}>
          <b>App failed to start</b>
          <pre style={{whiteSpace: 'pre-wrap', marginTop: 12, fontFamily: 'system-ui, sans-serif', fontSize: 13}}>{this.state.error}</pre>
          <p style={{marginTop: 16, color: '#374151', fontSize: 13}}>
            Try: stop the dev server, run <code>npm run dev</code> again, then hard-refresh (Ctrl+Shift+R).
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

// Initialize GoogleAuth for web/native (required for web; safe on native)
try {
  const clientId = (import.meta as any).env?.VITE_GOOGLE_WEB_CLIENT_ID;
  if (clientId) {
    GoogleAuth.initialize({
      clientId,
      scopes: ["profile", "email"],
      grantOfflineAccess: false,
    });
  } else {
    if (Capacitor.getPlatform() === "web") {
      console.warn("VITE_GOOGLE_WEB_CLIENT_ID is not set; Google login may not work on web.");
    }
  }
} catch (e) {
  console.warn("GoogleAuth init skipped:", e);
}

const root=ReactDOM.createRoot(document.getElementById("root")!)
async function start(){
  let close:undefined|(()=>void)
  if(businessStage() && !window.sessionStorage.getItem(selector)){
    const {supabase}=await import('./supabaseClient')
    const {data:{session}}=await supabase.auth.getSession()
    if(session?.user){
      const {default:Workspace}=await import('./ownership/BusinessWorkspace')
      root.render(<ErrorBoundary><main className="max-w-3xl mx-auto p-4">
        <Workspace uid={session.user.id}/>
        <button className="p-3 text-blue-700" onClick={async()=>{await supabase.auth.signOut({scope:'local'});location.replace('/login')}}>Sign out</button>
      </main></ErrorBoundary>)
      return
    }
    supabase.auth.onAuthStateChange((event,next)=>{
      if(event==='SIGNED_IN' && next?.user)location.replace('/settings/account')
    })
  }
  if(businessStage() && window.sessionStorage.getItem(selector)){
    const tab=window.sessionStorage
    try{
      const {supabase}=await import('./supabaseClient')
      close=await mountSeller(supabase)
      const scope=activeBusiness()
      if(Capacitor.isNativePlatform() && scope?.generation===1 && scope.namespace===scope.uid &&
        !localStorage.getItem('verified-originals:v1')){
        const {data,error}=await supabase.rpc('cs_originals',{bid:scope.id})
        if(error)throw error
        if(data?.length){
          const {importOriginals}=await import('./ownership/filesystem.mjs')
          await importOriginals(data,Capacitor.getPlatform())
          localStorage.setItem('verified-originals:v1','1')
        }
      }
    }catch{
      root.render(<main className="p-6">Business access could not be verified. Your local data is unchanged.
        <button className="block p-3 text-blue-700" onClick={()=>{tab.removeItem(selector);location.replace('/settings/account')}}>Return to account</button>
      </main>)
      return
    }
  }
  const {default:App}=await import("./App.tsx")
  root.render(<ErrorBoundary>
    {close && <button type="button" className="fixed bottom-3 left-3 z-[9999] bg-blue-700 text-white rounded-lg p-2 text-sm" onClick={close}>Switch business</button>}
    <App/>
  </ErrorBoundary>)
}
void start()
