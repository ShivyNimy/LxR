import * as THREE from 'three';
// Optional single-pass contrast curve, warm highlights and vignette after scene rendering.
export function film() {
  const buffer = new THREE.WebGLRenderTarget(1, 1);
  const screen = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const shader = new THREE.ShaderMaterial({
    uniforms: { image: { value: buffer.texture } },
    vertexShader: `varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 v;uniform sampler2D image;
  void main(){vec3 c=texture2D(image,v).rgb;vec2 d=v-.5;
    c=mix(c,smoothstep(vec3(0.),vec3(1.),c),.24)*vec3(1.06,1.,.96);
    gl_FragColor=vec4(c*(1.-.69*dot(d,d)),1.);
    #include <colorspace_fragment>
  }`,
  });
  const plane = new THREE.PlaneGeometry(2, 2);
  screen.add(new THREE.Mesh(plane, shader));
  return {
    draw(r: THREE.WebGLRenderer, scene: THREE.Scene, view: THREE.Camera) {
      buffer.setSize(r.domElement.width, r.domElement.height);
      r.setRenderTarget(buffer);
      r.render(scene, view);
      r.setRenderTarget(null);
      r.render(screen, camera);
    },
    dispose() {
      plane.dispose();
      shader.dispose();
      buffer.dispose();
    },
  };
}
