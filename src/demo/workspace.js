// Keep the existing download option available across registration without reading account data.
export async function exportDraft(items){
  const {default:Zip}=await import('jszip');
  const archive=new Zip();
  const products=items.map(({id,name,subtitle,category,price1,price2,wholesaleStock,imageUrl,catalogueData},index)=>{
    const product={id,name,subtitle,category,price1,price2,wholesaleStock,catalogueData};
    const photo=/^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(imageUrl||'');
    if(photo){
      product.imageFilename='product-'+index+'.'+photo[1];
      product.imagePath='images/'+product.imageFilename;
      archive.file(product.imagePath,photo[2],{base64:true});
    }
    return product;
  });
  archive.file('catalogue-data.json',JSON.stringify({version:2,products,deleted:[],
    categories:[...new Set(products.flatMap(p=>p.category||[]))]}));
  const link=document.createElement('a');
  link.href=URL.createObjectURL(await archive.generateAsync({type:'blob'}));
  link.download='CatShare-demo-products.zip';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
