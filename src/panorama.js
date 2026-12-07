import * as THREE from 'three';

// Six small previews remain resident. Visible high-resolution tiles are streamed
// with bounded concurrency and an LRU cache instead of six resident 4K textures.
export async function createPanorama(scene, renderer, origin, manifest, invalidate, base) {
  const loader = new THREE.TextureLoader();
  const cache = new Map(), records = [], active = new Set();
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  let queue = [], inflight = 0, clock = 0, level = 1024, failures = 0, suspended = false;
  const maxTiles = 88, concurrency = 3, tileSize = manifest.tileSize;
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  function texture(tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    return tex;
  }
  function geometry(face, x0, y0, x1, y1, gutter = 0) {
    const f = new THREE.Vector3(...face.forward), r = new THREE.Vector3(...face.right), u = new THREE.Vector3(...face.up);
    const vertices = [];
    // Tile y is measured from the top of the face image.
    for (const [x,y] of [[x0,y1],[x1,y1],[x1,y0],[x0,y0]]) {
      vertices.push(...origin.clone().addScaledVector(f,100).addScaledVector(r,200*x-100).addScaledVector(u,100-200*y).toArray());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute([gutter,gutter,1-gutter,gutter,1-gutter,1-gutter,gutter,1-gutter],2));
    g.setIndex([0,1,2,0,2,3]);g.computeBoundingSphere();
    return g;
  }
  function mesh(g, tex, order) {
    const m = new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:texture(tex),side:THREE.DoubleSide,depthTest:false,depthWrite:false}));
    m.renderOrder=order;scene.add(m);return m;
  }
  await Promise.all(manifest.faces.map(async face => {
    mesh(geometry(face,0,0,1,1),await loader.loadAsync(`${base}/preview/${face.name}.webp`),0);
    for (const size of manifest.levels) {
      const n=size/tileSize;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
        const g=geometry(face,x/n,y/n,(x+1)/n,(y+1)/n,manifest.gutter/(tileSize+2*manifest.gutter));
        records.push({key:`${size}/${face.name}/${y}/${x}`,size,g,sphere:g.boundingSphere,mesh:null,loading:false,retryAt:0,last:0});
      }
    }
  }));
  function evict() {
    const unused=[...cache.values()].filter(r=>!active.has(r.key)).sort((a,b)=>a.last-b.last);
    while(cache.size>maxTiles && unused.length) {
      const r=unused.shift();scene.remove(r.mesh);r.mesh.material.map.dispose();r.mesh.material.dispose();r.mesh=null;cache.delete(r.key);
    }
  }
  function pump() {
    while(inflight<concurrency && queue.length) {
      const r=queue.shift();if(r.mesh||r.loading||!active.has(r.key)||Date.now()<r.retryAt)continue;
      r.loading=true;inflight++;
      loader.loadAsync(`${base}/tiles/${r.key}.webp`).then(tex=>{
        if(suspended){tex.dispose();return;}
        r.mesh=mesh(r.g,tex,r.size===1024?1:2);r.mesh.visible=active.has(r.key);r.last=++clock;cache.set(r.key,r);evict();invalidate();
      }).catch(()=>{failures++;r.retryAt=Date.now()+5000;}).finally(()=>{r.loading=false;inflight--;pump();});
    }
  }
  return {
    suspend(){suspended=true;queue=[];active.clear();for(const r of cache.values()){scene.remove(r.mesh);r.mesh.material.map.dispose();r.mesh.material.dispose();r.mesh=null;}cache.clear();},
    update(camera,height,pixelRatio) {
      suspended=false;
      const required=height*pixelRatio/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*1.5;
      level=manifest.levels.find(n=>n>=required)||manifest.levels.at(-1);
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(projection);
      active.clear();queue=[];
      const gaze=new THREE.Vector3();camera.getWorldDirection(gaze);
      const priority=(a,b)=>a.size-b.size||b.sphere.center.clone().sub(origin).normalize().dot(gaze)-a.sphere.center.clone().sub(origin).normalize().dot(gaze);
      // Keep the cache bound even at extreme aspect ratios. Peripheral tiles
      // fall back to the coarse layer instead of exhausting GPU memory.
      const wantedRecords=records.filter(r=>(r.size===1024||r.size===level)&&frustum.intersectsSphere(r.sphere)).sort(priority).slice(0,maxTiles);
      const wantedKeys=new Set(wantedRecords.map(r=>r.key));
      for(const r of records) {
        const wanted=wantedKeys.has(r.key);
        if(wanted){active.add(r.key);r.last=++clock;if(!r.mesh&&!r.loading)queue.push(r);}
        if(r.mesh)r.mesh.visible=wanted;
      }
      // Coarse fallback first, then sharp tiles nearest the direction of gaze.
      queue.sort(priority);
      evict();pump();
    },
    get status(){return {level,resident:cache.size,inflight,queued:queue.length,visible:active.size,missing:records.filter(r=>active.has(r.key)&&!r.mesh).length,failures,maxTiles};}
  };
}
