// =====================================================================
//  Character customisation ("wardrobe")
//
//  Options come from public/models/wardrobe/wardrobe.json (built by
//  tools/character/build-wardrobe.mjs):
//    outfit — whole-body variants (Ara removes skin hidden under clothes,
//             so body and outfit swap together). Lazy-loaded GLBs.
//    hair   — hair-only parts. Lazy-loaded GLBs.
//    skin   — skin texture swap (all MakeHuman skins share the same UVs)
//    eyes   — iris texture swap
//    shoes  — tint of the (white) sneaker leather
//  Every variant was generated from the same body parameters, so its
//  meshes can be bound to the base model's skeleton: all animations, the
//  face controller and the typing clips keep working unchanged.
// =====================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { compactCharacterGeometry } from './character.js';

const STORAGE_KEY = 'devlife.look.v1';
const isPhone = (m) => /^Phone/i.test(m.material?.name || '');
const isHair = (m) => m.material?.name === 'Hair';

export class Wardrobe {
  constructor(model, face, baseUrl = './public/models/wardrobe/') {
    this.model = model;
    this.face = face;
    this.baseUrl = baseUrl;
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.texLoader = new THREE.TextureLoader();
    this.cache = new Map();     // file -> Promise<SkinnedMesh[]>
    this.texCache = new Map();  // file -> Promise<Texture>
    this.options = null;
    this.look = {};

    this.bones = {};
    model.traverse((b) => { if (b.isBone) this.bones[b.name] = b; });
    const skinned = [];
    model.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
    this.template = skinned[0];
    this.baseBody = skinned.filter((m) => !isHair(m) && !isPhone(m));
    this.baseHair = skinned.filter(isHair);
    this.active = { outfit: this.baseBody, hair: this.baseHair };

    // Materials that use the skin texture (body, and the mouth if shared).
    const skinMap = this.baseBody.find((m) => m.material.name === 'Skin')?.material.map;
    this.skinMaterialNames = new Set(this.baseBody.filter((m) => skinMap && m.material.map?.image === skinMap.image).map((m) => m.material.name));
    this.baseTextures = { skin: skinMap, eyes: this.baseBody.find((m) => m.material.name === 'Eyes')?.material.map };
  }

  async init() {
    const res = await fetch(this.baseUrl + 'wardrobe.json');
    if (!res.ok) throw new Error(`wardrobe.json: HTTP ${res.status}`);
    this.options = await res.json();
    for (const key of ['outfits', 'hair', 'skins', 'eyes', 'shoes']) {
      this.look[this.slot(key)] = (this.options[key].find((o) => o.base) || this.options[key][0]).id;
    }
    this.defaults = { ...this.look };
    return this.options;
  }

  /** wardrobe.json list name -> look slot name */
  slot(key) { return { outfits: 'outfit', hair: 'hair', skins: 'skin', eyes: 'eyes', shoes: 'shoes' }[key]; }

  saved() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
  }

  save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.look)); } catch { /* private mode etc. */ }
  }

  /** Apply a full or partial look; unknown ids are ignored. */
  async apply(look, { persist = true } = {}) {
    const order = ['outfit', 'hair', 'skin', 'eyes', 'shoes']; // outfit first: later steps style its materials
    for (const slot of order) {
      if (look?.[slot] === undefined) continue;
      try { await this.set(slot, look[slot], { persist: false }); }
      catch (e) { console.warn(`Wardrobe: could not apply ${slot} "${look[slot]}":`, e.message); }
    }
    if (persist) this.save();
  }

  async reset() { await this.apply(this.defaults); }

  async set(slot, id, { persist = true } = {}) {
    const listKey = { outfit: 'outfits', hair: 'hair', skin: 'skins', eyes: 'eyes', shoes: 'shoes' }[slot];
    const opt = this.options[listKey].find((o) => o.id === id);
    if (!opt) throw new Error(`unknown ${slot} "${id}"`);
    if (slot === 'outfit' || slot === 'hair') {
      const meshes = opt.base ? (slot === 'outfit' ? this.baseBody : this.baseHair)
        : await this.loadPart(`${slot}-${id}.glb`);
      for (const m of this.active[slot]) m.visible = false;
      for (const m of meshes) m.visible = true;
      this.active[slot] = meshes;
      this.look[slot] = id;
      // restyle the newly visible meshes with the current skin / eyes / shoes
      await this.applyMaterials();
      this.face?.setFollowers([...this.active.outfit, ...this.active.hair].filter((m) => !this.isBase(m)));
    } else {
      this.look[slot] = id;
      await this.applyMaterials();
    }
    if (persist) this.save();
  }

  isBase(m) { return this.baseBody.includes(m) || this.baseHair.includes(m); }

  async applyMaterials() {
    const visible = [...this.active.outfit, ...this.active.hair];
    const skinOpt = this.options.skins.find((o) => o.id === this.look.skin);
    const eyesOpt = this.options.eyes.find((o) => o.id === this.look.eyes);
    const shoeOpt = this.options.shoes.find((o) => o.id === this.look.shoes);
    const skinTex = skinOpt.base && this.isBaseOutfit() ? this.baseTextures.skin : await this.loadTexture(`textures/skin-${skinOpt.id}.webp`, this.baseTextures.skin);
    const eyesTex = eyesOpt.base && this.isBaseOutfit() ? this.baseTextures.eyes : await this.loadTexture(`textures/eyes-${eyesOpt.id}.webp`, this.baseTextures.eyes);
    for (const m of visible) {
      const mat = m.material, name = mat.name;
      if (this.skinMaterialNames.has(name) && skinTex) { mat.map = skinTex; mat.needsUpdate = true; }
      if (name === 'Eyes' && eyesTex) { mat.map = eyesTex; mat.needsUpdate = true; }
      if (name === 'Sneaker leather') mat.color.set(shoeOpt.color);
    }
  }

  isBaseOutfit() { return this.active.outfit === this.baseBody; }

  loadTexture(file, like) {
    if (!this.texCache.has(file)) {
      this.texCache.set(file, this.texLoader.loadAsync(this.baseUrl + file).then((t) => {
        // match glTF texture conventions of the original map
        t.flipY = false;
        t.colorSpace = THREE.SRGBColorSpace;
        if (like) { t.wrapS = like.wrapS; t.wrapT = like.wrapT; t.anisotropy = like.anisotropy; }
        return t;
      }));
    }
    return this.texCache.get(file);
  }

  /**
   * Dress another character (an NPC cloned from the base model) in a look,
   * without touching the player. Returns the part meshes that were added
   * (for the NPC's face controller to drive).
   */
  async dress(root, look) {
    const bones = {}; root.traverse((b) => { if (b.isBone) bones[b.name] = b; });
    const skinned = []; root.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
    const template = skinned[0], parent = template.parent;
    const body = skinned.filter((m) => !isHair(m) && !isPhone(m)), hair = skinned.filter(isHair);
    for (const m of skinned) m.material = m.material.clone();   // never share materials with the player
    for (const m of skinned.filter(isPhone)) m.visible = false;
    const attach = async (file) => (await this.loadPart(file)).map((src) => {
      const c = src.clone();
      c.material = src.material.clone();
      const sk = new THREE.Skeleton(src.skeleton.bones.map((b) => bones[b.name]), src.skeleton.boneInverses.map((x) => x.clone()));
      parent.add(c);
      c.bind(sk, template.bindMatrix);
      c.visible = true;
      return c;
    });
    const added = [];
    let visible = [...body, ...hair];
    const outfit = this.options.outfits.find((o) => o.id === look.outfit);
    if (outfit && !outfit.base) { const parts = await attach(`outfit-${outfit.id}.glb`); body.forEach((m) => { m.visible = false; }); added.push(...parts); visible = [...parts, ...hair]; }
    const hairOpt = this.options.hair.find((o) => o.id === look.hair);
    if (hairOpt && !hairOpt.base) { const parts = await attach(`hair-${hairOpt.id}.glb`); hair.forEach((m) => { m.visible = false; }); added.push(...parts); visible = visible.filter((m) => !hair.includes(m)).concat(parts); }
    const skinOpt = this.options.skins.find((o) => o.id === look.skin);
    const skinTex = skinOpt && !skinOpt.base ? await this.loadTexture(`textures/skin-${skinOpt.id}.webp`, this.baseTextures.skin) : null;
    const shoe = this.options.shoes.find((o) => o.id === look.shoes);
    for (const m of visible) {
      if (skinTex && this.skinMaterialNames.has(m.material.name)) { m.material.map = skinTex; m.material.needsUpdate = true; }
      if (shoe && m.material.name === 'Sneaker leather') m.material.color.set(shoe.color);
    }
    return added;
  }

  /** Load a variant GLB once, bind its skinned meshes to the base skeleton. */
  loadPart(file) {
    if (!this.cache.has(file)) {
      this.cache.set(file, this.loader.loadAsync(this.baseUrl + file).then((gltf) => {
        compactCharacterGeometry(gltf.scene);
        const meshes = [];
        gltf.scene.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
        if (!meshes.length) throw new Error(`${file}: no skinned meshes`);
        const parent = this.template.parent;
        for (const m of meshes) {
          const bones = m.skeleton.bones.map((b) => this.bones[b.name]);
          const missing = m.skeleton.bones.filter((b, i) => !bones[i]).map((b) => b.name);
          if (missing.length) throw new Error(`${file}: bones not in the base rig: ${missing.join(', ')}`);
          const skeleton = new THREE.Skeleton(bones, m.skeleton.boneInverses.map((x) => x.clone()));
          m.removeFromParent();
          parent.add(m);
          m.position.copy(this.template.position);
          m.quaternion.copy(this.template.quaternion);
          m.scale.copy(this.template.scale);
          m.bind(skeleton, this.template.bindMatrix);
          m.frustumCulled = false;
          m.castShadow = !m.material.transparent;
          m.receiveShadow = true;
          if (m.material.alphaTest > 0) m.material.alphaToCoverage = true;
          m.material.shadowSide = THREE.FrontSide;
          m.visible = false;
        }
        return meshes;
      }));
    }
    return this.cache.get(file);
  }
}
