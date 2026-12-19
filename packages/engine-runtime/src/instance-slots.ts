export interface InstanceSlot<Group> {
  readonly mesh:Group;
  readonly index:number;
}

/** Dense per-group indices. Owners mirror a removal by copying from -> index. */
export class InstanceSlots<Group> {
  private readonly forward=new Map<number,{mesh:Group;index:number}>();
  private readonly reverse=new Map<Group,number[]>();

  get size(){return this.forward.size;}
  groups(){return this.reverse.keys();}
  get(id:number):InstanceSlot<Group>|undefined{return this.forward.get(id);}
  idAt(mesh:Group,index:number){return this.reverse.get(mesh)?.[index]??0;}
  count(mesh:Group){return this.reverse.get(mesh)?.length??0;}

  add(id:number,mesh:Group){
    if(!Number.isSafeInteger(id)||id<=0||this.forward.has(id))throw Error('INSTANCE_ID');
    let ids=this.reverse.get(mesh);
    if(!ids)this.reverse.set(mesh,ids=[]);
    const index=ids.length;
    this.forward.set(id,{mesh,index});
    ids.push(id);
    return index;
  }

  remove(id:number){
    const slot=this.forward.get(id);
    if(!slot)return;
    const {mesh,index}=slot;
    const ids=this.reverse.get(mesh)!;
    const last=ids.pop()!;
    const from=ids.length;
    if(index!==from){
      ids[index]=last;
      this.forward.get(last)!.index=index;
    }
    if(!from)this.reverse.delete(mesh);
    this.forward.delete(id);
    return {mesh,index,from};
  }

  clear(){
    this.forward.clear();
    this.reverse.clear();
  }
}
