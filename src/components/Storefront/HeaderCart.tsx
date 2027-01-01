import {useRef} from 'react';
import {createPortal} from 'react-dom';
import {useWebsiteOrderBridge} from '../WebsiteBuilder/WebsiteOrderBridge';
import './header-cart.css';

export default function HeaderCart({preview}:{preview:boolean}) {
  const cart=useWebsiteOrderBridge()?.cart;
  const dialog=useRef<HTMLDialogElement>(null);
  if(!cart && !preview)return null;
  const count=cart?.count ?? 0;
  const close=()=>dialog.current?.close();
  return <>
    <button type="button" className="storefront-header-search__toggle cs-cart-button"
      aria-label={'Open cart, '+count+(count===1?' item':' items')} aria-haspopup="dialog"
      onClick={()=>dialog.current?.showModal()}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round">
        <path d="M4 7h16l1 14H3L4 7Z"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>
      </svg>
      {count>0 && <span>{count}</span>}
    </button>
    {createPortal(<dialog ref={dialog} className="cs-bag-panel" aria-label="Shopping cart"
      onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close()}}>
      <div>
        <header><strong>Your cart</strong><button type="button" aria-label="Close cart" onClick={close}>×</button></header>
        {cart?.items.length ? <>
          {cart.items.map(item=><article key={item.lineId}>
            {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy"/>}
            <div><strong>{item.name}</strong><small>{item.variantSummary}</small>
              <div className="cs-bag-qty">
                <button type="button" aria-label={'Decrease '+item.name} onClick={()=>cart.change(item.lineId,-item.quantityStep)}>−</button>
                {item.quantity}
                <button type="button" aria-label={'Increase '+item.name} onClick={()=>cart.change(item.lineId,item.quantityStep)}>+</button>
              </div>
            </div>
            <strong>{cart.price(item.rowTotal)}</strong>
          </article>)}
          <p aria-live="polite">Subtotal <strong>{cart.price(cart.total)}</strong></p>
          {cart.total<cart.minimum && <small>Minimum order {cart.price(cart.minimum)}</small>}
          <button type="button" className="cs-bag-buy" disabled={cart.total<cart.minimum}
            onClick={()=>{close();cart.checkout()}}>Checkout</button>
        </> : <p>Your cart is empty.</p>}
        <button type="button" className="cs-bag-back" onClick={close}>Continue shopping</button>
      </div>
    </dialog>,document.body)}
  </>;
}
