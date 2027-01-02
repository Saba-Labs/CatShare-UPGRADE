import {Filesystem as native,Directory} from '@capacitor/filesystem'
import {deviceFiles,copyOriginals} from './device.mjs'
import {deviceAccess} from './sellerScope.mjs'
export * from '@capacitor/filesystem'
export const Filesystem=deviceFiles(native,deviceAccess)

export async function importOriginals(manifest,platform){
  for(const directory of (platform==="android"?[Directory.External,Directory.Data]:[Directory.Data])){
    await copyOriginals(native,directory,deviceAccess,manifest)
  }
}
