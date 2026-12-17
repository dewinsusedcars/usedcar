import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT||4187);
const configPath=path.join(root,'.admin-config.json');
const catalogPath=path.join(root,'.catalog.json');
const uploadsPath=path.join(root,'uploads');
const sessions=new Map();
const seed=[
 {id:'nightfall',name:'Jaguar F-Type',year:2021,km:42000,fuel:'Petrol',trans:'Automatic',type:'luxury',displayType:'Coupe',variant:'F-Type',budget:'over-9',color:'Silver',ownership:'1st owner',photos:['gallery-jaguar.png'],sheet:true,sold:false,demo:true},
 {id:'wanderer',name:'BMW X5',year:2022,km:28000,fuel:'Diesel',trans:'Automatic',type:'suv',displayType:'SUV',variant:'X5',budget:'over-9',color:'Green',ownership:'1st owner',photos:['gallery-bmw.png'],sheet:true,sold:false,demo:true},
 {id:'city',name:'Audi A6',year:2020,km:36000,fuel:'Petrol',trans:'Automatic',type:'sedan',displayType:'Sedan',variant:'A6',budget:'over-9',color:'Grey',ownership:'2nd owner',photos:['gallery-audi.png'],sheet:true,sold:false,demo:true}
];
const readCatalog=()=>{try{return JSON.parse(fs.readFileSync(catalogPath,'utf8'))}catch{return structuredClone(seed)}};
const writeCatalog=cars=>{const tmp=catalogPath+'.tmp';fs.writeFileSync(tmp,JSON.stringify(cars,null,2));fs.renameSync(tmp,catalogPath)};
const text=(value,max=120)=>String(value??'').trim().slice(0,max);
const json=(res,status,value)=>{const body=JSON.stringify(value);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':Buffer.byteLength(body)});res.end(body)};
const hash=(password,salt)=>crypto.scryptSync(password,salt,64).toString('hex');
function passwordConfig(password){
 const salt=crypto.randomBytes(24).toString('hex');
 return JSON.stringify({salt,hash:hash(password,salt)});
}
const auth=req=>{const token=(req.headers.cookie||'').match(/(?:^|;\s*)dewins_session=([a-f0-9]+)/)?.[1];const expiry=token&&sessions.get(token);if(!expiry||expiry<Date.now()){if(token)sessions.delete(token);return false}return true};
const body=async req=>{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>22_000_000)throw Error('Request too large')}return JSON.parse(raw||'{}')};
const fail=(res,error,status=400)=>json(res,status,{error:String(error.message||error)});
const extension={'text/html':['.html'],'text/css':['.css'],'text/javascript':['.js','.mjs'],'image/png':['.png'],'image/jpeg':['.jpg','.jpeg'],'image/webp':['.webp'],'image/svg+xml':['.svg'],'model/gltf-binary':['.glb']};
const mime=ext=>Object.entries(extension).find(([,list])=>list.includes(ext))?.[0]||'application/octet-stream';
const views=['front','left','right','rear','dashboard','interior'];
const publicCar=({registrationNumber,history,...car})=>car;
function parsePhoto(value,id,view){if(typeof value!=='string')return null;const match=value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);if(!match)throw Error('Upload PNG, JPEG or WebP photos');const bytes=Buffer.from(match[2],'base64');if(bytes.length>3_000_000)throw Error('Each photo must be under 3 MB');const ext=match[1]==='jpeg'?'jpg':match[1];fs.mkdirSync(uploadsPath,{recursive:true});const name=`uploads/${id}-${view}.${ext}`;fs.writeFileSync(path.join(root,name),bytes);return name}
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);const pathname=decodeURIComponent(url.pathname);
 if(pathname.startsWith('/api/')){
  if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`)return fail(res,'Invalid origin',403);
  if(pathname==='/api/status'&&req.method==='GET')return json(res,200,{setupRequired:!fs.existsSync(configPath)});
  if(pathname==='/api/setup'&&req.method==='POST'){if(fs.existsSync(configPath))return fail(res,'Admin is already configured',409);const data=await body(req);if(typeof data.password!=='string'||data.password.length<10)return fail(res,'Use a password of at least 10 characters');fs.writeFileSync(configPath,passwordConfig(data.password),{flag:'wx',mode:0o600});return json(res,200,{ok:true})}
  if(pathname==='/api/login'&&req.method==='POST'){if(!fs.existsSync(configPath))return fail(res,'Set up admin first',409);const data=await body(req),saved=JSON.parse(fs.readFileSync(configPath,'utf8'));const expected=Buffer.from(saved.hash,'hex'),actual=Buffer.from(hash(String(data.password||''),saved.salt),'hex');if(!crypto.timingSafeEqual(expected,actual))return fail(res,'Incorrect password',401);const token=crypto.randomBytes(32).toString('hex');sessions.set(token,Date.now()+8*60*60*1000);res.setHeader('Set-Cookie',`dewins_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`);return json(res,200,{ok:true})}
  if(pathname==='/api/logout'&&req.method==='POST'){const token=(req.headers.cookie||'').match(/dewins_session=([a-f0-9]+)/)?.[1];if(token)sessions.delete(token);res.setHeader('Set-Cookie','dewins_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true})}
  if(pathname==='/api/me'&&req.method==='GET')return json(res,200,{authenticated:auth(req)});
  if(pathname==='/api/cars'&&req.method==='GET')return json(res,200,{cars:readCatalog().filter(car=>!car.sold).map(publicCar)});
  if(pathname==='/api/admin/cars'&&req.method==='GET'){if(!auth(req))return fail(res,'Sign in required',401);return json(res,200,{cars:readCatalog()})}
  if(pathname==='/api/admin/cars'&&req.method==='POST'){if(!auth(req))return fail(res,'Sign in required',401);const data=await body(req);const name=text(data.name),type=text(data.type),fuel=text(data.fuel),trans=text(data.trans),color=text(data.color),ownership=text(data.ownership),registrationNumber=text(data.registrationNumber,20).toUpperCase().replace(/\s+/g,'');const year=Number(data.year),km=Number(data.km);if(!/^[A-Z0-9-]{6,20}$/.test(registrationNumber))return fail(res,'Enter a valid registration number');if(!['Black','White','Silver','Grey','Red','Blue','Green','Other'].includes(color)||!['1st owner','2nd owner','3rd owner','4th owner & above'].includes(ownership))return fail(res,'Choose a colour and ownership');if(!name||!['hatchback','compact-suv','suv','sedan','mpv','pickup','luxury'].includes(type)||!['Petrol','Diesel','CNG','Hybrid','Electric'].includes(fuel)||!['Manual','Automatic'].includes(trans)||!Number.isInteger(year)||year<1990||year>2035||!Number.isFinite(km)||km<0) return fail(res,'Check the required vehicle fields');if(!Array.isArray(data.photos)||data.photos.length!==6||!data.photos[0])return fail(res,'Add all six car photos');const inspectionInput=data.inspection||{};const rating=value=>value===''||value==null?null:Number(value);const inspection={exterior:rating(inspectionInput.exterior),functional:rating(inspectionInput.functional),engine:rating(inspectionInput.engine),body:rating(inspectionInput.body),points:inspectionInput.points===''||inspectionInput.points==null?null:Number(inspectionInput.points),notes:text(inspectionInput.notes,1000)};if(['exterior','functional','engine','body'].some(key=>inspection[key]!==null&&(!Number.isInteger(inspection[key])||inspection[key]<0||inspection[key]>5))||inspection.points!==null&&(!Number.isInteger(inspection.points)||inspection.points<0||inspection.points>1000))return fail(res,'Check inspection values');const cars=readCatalog();if(cars.some(car=>car.registrationNumber===registrationNumber))return fail(res,'Registration number already exists');const id=crypto.randomUUID();const photos=data.photos.map((photo,index)=>parsePhoto(photo,id,views[index]));const car={id,name,registrationNumber,year,km,fuel,trans,type,displayType:text(data.displayType)||type,variant:text(data.variant),budget:text(data.budget),color,ownership,inspection,photos,sheet:false,sold:false,demo:false,history:[{event:'Added',at:new Date().toISOString()}]};cars.push(car);writeCatalog(cars);return json(res,201,{car})}
  const sold=pathname.match(/^\/api\/admin\/cars\/([a-z0-9-]+)\/sold$/);if(sold&&req.method==='PATCH'){if(!auth(req))return fail(res,'Sign in required',401);const data=await body(req),cars=readCatalog(),car=cars.find(x=>x.id===sold[1]);if(!car)return fail(res,'Car not found',404);const next=Boolean(data.sold);if(car.sold!==next){car.sold=next;car.history??=[];car.history.push({event:next?'Sold':'Restored',at:new Date().toISOString()})}writeCatalog(cars);return json(res,200,{car})}
  return fail(res,'Not found',404);
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return fail(res,'Method not allowed',405);
 const relative=pathname==='/'?'index.html':pathname.replace(/^\//,'');if(relative.split('/').some(part=>part.startsWith('.'))||relative.includes('\\'))return fail(res,'Not found',404);const filename=path.resolve(root,relative);if(!filename.startsWith(root+path.sep))return fail(res,'Not found',404);const stat=fs.statSync(filename,{throwIfNoEntry:false});if(!stat?.isFile())return fail(res,'Not found',404);res.writeHead(200,{'Content-Type':mime(path.extname(filename)),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});if(req.method==='HEAD')res.end();else fs.createReadStream(filename).pipe(res);
}catch(error){fail(res,error,error.code==='ENOENT'?404:400)}});
if(process.argv[2]==='--reset-admin'){
 const password=process.stdin.isTTY?'':fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');
 if(password.length<10){
  console.error('Pipe a password of at least 10 characters to this command.');
  process.exitCode=1;
 }else{
  const temporaryConfig=`${configPath}.${crypto.randomUUID()}.tmp`;
  try{
   fs.writeFileSync(temporaryConfig,passwordConfig(password),{flag:'wx',mode:0o600});
   fs.renameSync(temporaryConfig,configPath);
  }finally{
   fs.rmSync(temporaryConfig,{force:true});
  }
  console.log('Local admin password updated.');
 }
}else{
 server.listen(port,'127.0.0.1',()=>console.log(`DEWINS showroom: http://127.0.0.1:${port}`));
}
