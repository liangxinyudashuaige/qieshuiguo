import * as THREE from 'three';

export const createEmojiTexture = (emoji: string, size: number = 128): THREE.Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.font = `${size * 0.8}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, size / 2, size / 2 + size * 0.1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

// Pre-create generic geometries/materials to reuse
export const fruitMaterials = {
  watermelon: new THREE.SpriteMaterial({ map: createEmojiTexture('🍉') }),
  poop: new THREE.SpriteMaterial({ map: createEmojiTexture('💩') }),
  bomb: new THREE.SpriteMaterial({ map: createEmojiTexture('💣') }),
  earth: new THREE.MeshPhongMaterial({ 
    color: 0x2233ff, 
    wireframe: true,
    emissive: 0x112244 
  })
};
