import React, {useState} from 'react';
import {Link, useLocation} from 'react-router-dom';
import {Capacitor} from '@capacitor/core';
import {FiEye, FiEyeOff, FiLock, FiPlayCircle, FiCheck, FiShoppingBag, FiMenu} from 'react-icons/fi';
import './SellerEntry.css';

function GoogleIcon() {
  return (
    <svg
      className="h-[18px] w-[18px] shrink-0 sm:h-5 sm:w-5"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function PasswordField({id, label, ...props}: React.InputHTMLAttributes<HTMLInputElement> & {label:string}) {
  const [visible, setVisible] = useState(false);
  return <div>
    <label htmlFor={id}>{label}</label>
    <div className="cs-field">
      <FiLock aria-hidden />
      <input {...props} id={id} type={visible?'text':'password'} required />
      <button type="button" aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()}
        aria-controls={id} onClick={()=>setVisible(!visible)}>
        {visible?<FiEyeOff/>:<FiEye/>}
      </button>
    </div>
  </div>;
}

type Props = {
  signup?:boolean;
  busy:boolean;
  error:string;
  google:()=>void;
  children: React.ReactNode;
  confirmation?:string|null;
};

export default function SellerEntry({signup,busy,error,google,children,confirmation}:Props){
  const native=Capacitor.isNativePlatform();
  const switching = useLocation().state?.fromAccountSwitch === true;
  return <main className={'cs-entry'+(native?' cs-native':'')}>
    <div className="cs-intro">
      <Link className="cs-mark" to="/website" aria-label="About CatShare">
        <img src="/CatShare_logo.png" alt=""/>CatShare
      </Link>
      <div className={confirmation?"cs-pitch cs-confirmed":"cs-pitch"}>
        <div className="cs-window" aria-hidden="true">
          <div><FiMenu/>Aurora Boutique<FiShoppingBag/></div>
          <div className="cs-products">
            <span>Gulab Kurta</span><span>Cedar Maxi</span><span>Olive Set</span>
          </div>
          <div className="cs-order"><FiCheck/> Order received</div>
          <svg viewBox="0 0 50 50" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
            <path d="M10 5l5 17M34 10L24 25M45 32l-16 3"/>
          </svg>
        </div>
        <h2>Your shop, ready to share.</h2>
        {!confirmation && <div className="cs-greeting">
          <h1>{signup?'Start selling free':'Welcome back'}</h1>
          <p>{signup?'Create your CatShare account.':'Your shop, ready to share.'}</p>
        </div>}
        <p>Build a catalogue, share your store link and manage orders in one place.</p>
      </div>
      {!native && <div className="cs-demo">
        <a href="/demo" className="cs-try" aria-describedby="cs-demo-note">
          <FiPlayCircle aria-hidden/>Try live demo
        </a>
        <small id="cs-demo-note">No signup required</small>
      </div>}
    </div>
    <div className="cs-panel">
      <div className="cs-form">
        {confirmation ? <>
          <h1>Check your inbox</h1>
          <p>Open the link we sent to <strong>{confirmation}</strong> to confirm your account. Check your spam folder if you don’t see it.</p>
          <Link className="cs-primary" to="/login">Back to log in</Link>
        </> : <>
          <nav className={'cs-switch'+(switching?' cs-switched':'')} aria-label="Account access">
            {([['/login','Log in'],['/register','Sign up free']] as const).map(([to,label])=>{
              const active = (to==='/register') === Boolean(signup);
              return active ? <span key={to} aria-current="page">{label}</span> :
                <Link key={to} to={to} state={{fromAccountSwitch:true}}>{label}</Link>;
            })}
          </nav>
          <h1 className="cs-wide">{signup?'Create your free account':'Welcome back'}</h1>
          <p className="cs-wide">{signup?'Add your first product and share your catalogue.':'Log in to manage your products and orders.'}</p>
          {error && <div role="alert">{error}</div>}
          <fieldset disabled={busy} aria-busy={busy}>
            <button type="button" className="cs-google" onClick={google}><GoogleIcon/>Continue with Google</button>
            <div className="cs-or">or use email</div>
            {children}
          </fieldset>
          {busy && <div role="status">{signup?'Creating your account…':'Logging in…'}</div>}
        </>}
        <Link className="cs-about" to="/website">About CatShare</Link>
      </div>
    </div>
  </main>;
}
