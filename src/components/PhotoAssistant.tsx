import {useEffect,useRef,useState,type ChangeEvent} from 'react';

type Props={currentImage?:string;onFile:(file:File|null)=>void;initialPhoto?:File|null;draftMode?:boolean;storageAvailable?:boolean};
export function PhotoPicker({currentImage,onFile,initialPhoto=null,draftMode=false,storageAvailable}:Props){
 const [photo,setPhoto]=useState<File|null>(initialPhoto),[preview,setPreview]=useState(''),[error,setError]=useState('');
 const inputRef=useRef<HTMLInputElement>(null);
 const remove=()=>{setPhoto(null);onFile(null);setError('');if(inputRef.current)inputRef.current.value=''};
 useEffect(()=>{if(!photo){setPreview('');return}const url=URL.createObjectURL(photo);setPreview(url);return ()=>URL.revokeObjectURL(url)},[photo]);
 const changed=(event:ChangeEvent<HTMLInputElement>)=>{
  const file=event.currentTarget.files?.[0]||null;setError('');
  if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12000000)){setPhoto(null);onFile(null);setError('Escolha uma foto JPG, PNG ou WebP de até 12 MB.');event.currentTarget.value='';return}
  setPhoto(file);onFile(file);
 };
 return <section className="ai-photo-box" aria-label="Foto do anúncio">
  <div className="photo-heading"><strong>Foto de capa do anúncio</strong><span className="field-help">1 foto · opcional · JPG, PNG ou WebP, até 12 MB. O sistema mostra a foto inteira, sem cortar. Dica: deixe uma margem nas bordas e não coloque texto colado na lateral, para nada sumir no celular.</span></div>
  {storageAvailable===false&&<p role="status" className="field-help">O envio de fotos está indisponível por enquanto. Você pode publicar seu anúncio sem foto.</p>}
  <label className="ai-photo-picker"><span>Foto de capa (opcional)</span><span className="photo-picker-action">{photo||currentImage?'Trocar foto':'Escolher foto'}</span><input ref={inputRef} className="photo-file-input" aria-label="Foto de capa (opcional)" disabled={storageAvailable===false} type="file" accept="image/jpeg,image/png,image/webp" onChange={changed}/></label>
  {(preview||currentImage)&&<figure className="photo-card-preview"><div className="photo-card-preview-frame"><img className="photo-card-preview-backdrop" src={preview||currentImage} alt="" aria-hidden="true"/><img className="photo-card-preview-photo" src={preview||currentImage} alt={preview?'Foto escolhida para o anúncio':'Foto atual do anúncio'}/></div><figcaption>Prévia de como a capa aparece no card do celular: foto inteira, sem corte. Se algum texto ficar pequeno ou colado na borda, troque a imagem.</figcaption></figure>}
  {photo&&<button type="button" className="button outline photo-remove" onClick={remove}>Remover foto escolhida</button>}
  {error&&<p role="alert" className="form-error">{error}</p>}

  {draftMode&&<p className="field-help">A foto fica disponível enquanto esta página estiver aberta. Se fechar ou atualizar, escolha a foto novamente antes de publicar.</p>}
 </section>;
}
