const frame=document.querySelector('iframe');
const status=document.getElementById('status');
window.addEventListener('message',event=>{
  if(event.source!==frame.contentWindow||event.origin!==location.origin)return;
  if(event.data?.visitorStatus)status.textContent=event.data.visitorStatus;
  if(event.data?.exitVisitor)location.assign('/login');
});
document.getElementById('reset').onclick=()=>{
  if(confirm('Reset your demo edits and restore the sample catalogue? Your seller account stays unchanged.'))
    frame.contentWindow.postMessage('reset-demo',location.origin);
};
