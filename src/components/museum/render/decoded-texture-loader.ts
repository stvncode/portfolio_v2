import * as THREE from "three";

/**
 * THREE.TextureLoader that also decodes each image off the main thread for its first upload, so even a 2k atlas goes to
 * the GPU without stalling a frame. Later uploads read the image element again. Its textures never flip: keep `flipY` off.
 */
export class DecodedTextureLoader extends THREE.TextureLoader {
  load(
    url: string,
    onLoad?: (texture: THREE.Texture) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ): THREE.Texture {
    return super.load(url, (texture) => void decode(texture).then(() => onLoad?.(texture)), onProgress, onError);
  }
}

/** Swaps in a decoded copy of the texture's image until it is uploaded. Where the browser can't, the element stays. */
async function decode(texture: THREE.Texture) {
  const image = texture.image as HTMLImageElement;
  try {
    // From the cached file: browsers decode a file in the background, but an element on the main thread.
    const file = await (await fetch(image.src, { cache: "force-cache" })).blob();
    const bitmap = await createImageBitmap(file, { premultiplyAlpha: "none" });
    texture.image = bitmap;
    texture.onUpdate = () => {
      texture.image = image;
      bitmap.close();
    };
  } catch {
    // The upload decodes the element instead.
  }
}
