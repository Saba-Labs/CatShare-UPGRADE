export async function uploadProductImageToR2({dataUrl}){
  if(!/^data:image\/(png|jpe?g|webp);base64,/i.test(dataUrl))throw Error('Use a JPG, PNG or WebP in this demo.');
  return {url:dataUrl,key:'browser-only'};
}
