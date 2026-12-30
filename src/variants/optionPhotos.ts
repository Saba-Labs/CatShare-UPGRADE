import type {Definition} from './model';

export function photoSize(width:number,height:number){
  if(width<1||height<1)throw Error('Choose a readable photo.');
  const scale=Math.min(1,480/Math.max(width,height));
  return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))];
}

export async function previewPhoto(file:File){
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type))throw Error('Choose a JPG, PNG or WebP photo.');
  const src=URL.createObjectURL(file);
  try{
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{
      image.onload=()=>resolve();
      image.onerror=()=>reject(Error('Cannot read this photo. Choose another one.'));
      image.src=src;
    });
    const canvas=document.createElement('canvas');
    [canvas.width,canvas.height]=photoSize(image.naturalWidth,image.naturalHeight);
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error('Could not prepare the photo.');
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return file.type==='image/jpeg'?canvas.toDataURL('image/jpeg',0.87):canvas.toDataURL('image/png');
  }finally{URL.revokeObjectURL(src)}
}

export type PhotoCache=Map<string,{preview:string;url:string}>;

// Stage photos locally until Save. Keep completed uploads across a failed save
// so retrying a batch never needs to upload those files a second time.
export async function uploadOptions(group:Definition,cache:PhotoCache,
  upload:(args:{productId:string;dataUrl:string})=>Promise<{url:string}>):Promise<Definition>{
  const options=[];
  for(const option of group.options){
    const preview=option.image;
    if(!preview||/^https:\/\//i.test(preview)){options.push(option);continue}
    if(!/^data:image\/(jpeg|png);base64,/.test(preview))throw Error('Choose a valid photo or HTTPS link for '+option.label+'.');
    const previous=cache.get(option.id);
    if(previous?.preview===preview){options.push({...option,image:previous.url});continue}
    try{
      const {url}=await upload({productId:'variant_option_'+option.id.replace(/[^a-zA-Z0-9_-]/g,''),dataUrl:preview});
      if(!/^https:\/\//i.test(url))throw Error();
      cache.set(option.id,{preview,url});
      options.push({...option,image:url});
    }catch{
      throw Error('Could not upload the photo for '+option.label+'. Check your connection and cloud sync, then save again.');
    }
  }
  return {...group,options};
}
