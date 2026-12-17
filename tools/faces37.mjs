import {Vector3} from '../../shooter/node_modules/three/build/three.module.js'
const point=new Vector3()
export function append(out,at,geometry,matrix,tag){
    const vertices=geometry.attributes.position,index=geometry.index
    for(let i=0;i<(index||vertices).count;i++){
        if(i%3===0)out[at++]=tag
        point.fromBufferAttribute(vertices,index?index.getX(i):i).applyMatrix4(matrix).toArray(out,at)
        at+=3
    }
    return at
}
