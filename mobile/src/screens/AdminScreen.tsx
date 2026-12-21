import {useCallback,useEffect,useState} from "react";
import {Alert,ScrollView,Text,TextInput,TouchableOpacity,View} from "react-native";
import {api,json} from "../api/client";
import {colors,styles} from "../theme";
import type {Child,Session} from "../types";
import {ageLabel,canSchedule,dayInKorea,endDay,label,sessionOptions,type Note,type Row,type Action} from "../../../shared/attendance";

const wrap={flexDirection:"row",gap:6,flexWrap:"wrap",marginVertical:8} as const;
const failure=(e:unknown)=>Alert.alert("확인",e instanceof Error?e.message:"처리하지 못했습니다.");
function Btn({title,tap,active=false,disabled=false}:{title:string;tap:()=>void;active?:boolean;disabled?:boolean}){
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={tap}
    style={[styles.button,{minHeight:44,paddingHorizontal:11,opacity:disabled?0.45:1,backgroundColor:active?colors.ink:colors.paper,borderColor:colors.line,borderWidth:1}]}>
    <Text style={{fontWeight:"700",color:active?"white":colors.ink}}>{title}</Text>
  </TouchableOpacity>;
}
export function AdminScreen(){
  const [day,setDay]=useState(dayInKorea());
  const [page,setPage]=useState("출석부");
  const [sessions,setSessions]=useState<Session[]>([]);
  const [selected,select]=useState("");
  const [revision,refresh]=useState(0);
  const reload=useCallback(()=>refresh(v=>v+1),[]);
  useEffect(()=>{
    let live=true;
    api<{sessions:Session[]}>("/api/v1/sessions?from="+day+"&to="+day)
      .then(d=>{if(live)setSessions(d.sessions);}).catch(failure);
    return ()=>{live=false;};
  },[day,revision]);
  const session=sessions.find(s=>s.id===selected)??sessions[0];
  function shift(offset:number){
    setDay(offset?new Date(Date.parse(day)+86400000*offset).toISOString().slice(0,10):dayInKorea());
    setSessions([]);select("");reload();
  }
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>ADMIN CONSOLE</Text>
    <Text style={styles.title}>수업 관리</Text>
    <Text style={[styles.muted,{marginVertical:12}]}>수업 열기·닫기와 신청 현황을 실시간으로 관리합니다.</Text>
    <View style={wrap}>{["출석부","원생","수업 설정"].map(p=><Btn key={p} title={p} active={p===page} tap={()=>setPage(p)}/>)}</View>
    {page==="수업 설정"&&<Upcoming key={revision} reload={reload}/>}
    {page==="원생"?<Students/>:<>
      <Text style={styles.muted}>{day}</Text>
      <View style={wrap}><Btn title="전날" tap={()=>shift(-1)}/><Btn title="오늘" tap={()=>shift(0)}/><Btn title="다음 날" tap={()=>shift(1)}/></View>
      <View style={wrap}>{sessions.map(s=><Btn key={s.id} active={s===session} title={s.startTime} tap={()=>select(s.id)}/>)}</View>
      {session?<><Text style={{fontWeight:"700"}}>{session.title} · {session.startTime}–{session.endTime}</Text>
        <Text style={styles.muted}>확정 {session.confirmedCount}/{session.capacity}명 · 대기 {session.waitingCount}/{session.waitCapacity}명</Text>
        {session.status==="cancelled"?<Text>휴강</Text>:page==="출석부"?<Roll key={session.id} session={session} reload={reload}/>:<Settings key={session.id} session={session} reload={reload}/>}
      </>:<Text>등록된 수업이 없습니다.</Text>}
      {page==="수업 설정"&&<Settings key={day} day={day} reload={reload}/>}
    </>}
  </ScrollView>;
}

function Roll({session,reload}:{session:Session;reload:()=>void}){
  const [rows,setRows]=useState<Row[]>([]);
  const [detail,setDetail]=useState("");
  const [menu,setMenu]=useState("");
  const [memo,setMemo]=useState("");
  const [busy,setBusy]=useState(false);
  const [slots,setSlots]=useState<Session[]|null>(null);
  const base="/api/v1/sessions/"+session.id;
  const load=useCallback(async()=>setRows((await api<{roster:Row[]}>(base+"/roster")).roster),[base]);
  useEffect(()=>{const timer=setTimeout(()=>load().catch(failure),0);return ()=>clearTimeout(timer);},[load]);
  const dirty=!!detail && memo!==(rows.find(r=>r.id===detail)?.memo??"");
  function checkMemo(){
    if(dirty) Alert.alert("수업 메모","작성 중인 수업 메모를 먼저 저장해 주세요.");
    return !dirty;
  }
  async function choose(r:Row){
    if(!checkMemo())return;
    setBusy(true);setMenu("");setDetail(r.id);
    if(detail!==r.id)setMemo(r.memo??"");
    try{
      const data=await api<{sessions:Session[]}>("/api/v1/sessions?childId="+r.childId+"&from="+dayInKorea()+"&to="+endDay(session.sessionDate));
      setSlots(sessionOptions(data.sessions,session.id));
    }catch(e){failure(e);}finally{setBusy(false);}
  }
  async function save(r:Row,action:Action|"save"|"delete",targetSessionId?:string){
    if(action!=="save"&&action!=="delete"&&!checkMemo())return;
    if(busy)return;setBusy(true);
    try{
      if(action==="save"||action==="delete"){
        await api(base+"/notes",json(action==="save"?"PUT":"DELETE",{reservationId:r.id,version:r.memoVersion??0,body:memo}));
        await load();
      }else{
        const result=await api<{roster:Row[]}>(base+"/roster",json("PATCH",{reservationId:r.id,action,targetSessionId}));
        setRows(result.roster);reload();
      }
      setDetail("");setMenu("");setSlots(null);
    }catch(e){failure(e);}finally{setBusy(false);}
  }
  return <View style={{marginTop:12}}>{rows.map(r=><View key={r.id} style={styles.card}>
    <TouchableOpacity disabled={busy||r.status==="waiting"} onPress={()=>{if(!checkMemo())return;setDetail(detail===r.id?"":r.id);setSlots(null);setMenu("");setMemo(r.memo??"");}}>
      <Text style={{fontSize:18,fontWeight:"800"}}>{r.childName} <Text style={{fontSize:12,color:colors.muted}}>{ageLabel(r.birthYear)}</Text>
        {r.bookingType==="makeup"&&<Text style={{fontSize:13,color:colors.orange}}> 보강수업 {r.originDate}</Text>}</Text>
      <Text style={styles.muted}>{label(r)}</Text>
    </TouchableOpacity>
    {r.status==="confirmed"&&!r.attendedAt&&<View style={wrap}>
      <Btn title="출석" active disabled={busy||session.sessionDate>dayInKorea()} tap={()=>save(r,"present")}/>
      <Btn title="결석" disabled={busy} tap={()=>setMenu(menu===r.id?"":r.id)}/>
    </View>}
    {menu===r.id&&<View style={wrap}>
      <Btn title="결석" disabled={busy} tap={()=>save(r,"absent")}/>
      {canSchedule(r)&&<><Btn title="보강 일정 미정" disabled={busy} tap={()=>save(r,"pending")}/>
        <Btn title="보강 예약 완료" disabled={busy} tap={()=>choose(r)}/></>}
    </View>}
    {detail===r.id&&<>
      {canSchedule(r)&&<Btn title="보강 날짜 정하기" disabled={busy} tap={()=>choose(r)}/>}
      {slots&&<><Text>{slots.length?"시간을 누르면 바로 예약됩니다.":"예약 가능한 수업이 없습니다."}</Text>
        <View style={wrap}>{slots.map(s=><Btn key={s.id} disabled={busy} title={s.sessionDate.slice(5)+" "+s.startTime} tap={()=>save(r,"schedule",s.id)}/>)}</View></>}
      <Text style={{marginVertical:10}}>수업 메모</Text>
      {dirty&&<Btn title="입력 취소" tap={()=>setMemo(r.memo??"")}/>}
      <TextInput editable={!busy} multiline maxLength={3000} style={[styles.input,{minHeight:94}]} value={memo} onChangeText={setMemo}/>
      <View style={wrap}><Btn title="메모 저장" disabled={busy||!memo.trim()} active tap={()=>save(r,"save")}/>
        {r.memo&&<Btn title="삭제" disabled={busy} tap={()=>Alert.alert("메모 삭제","삭제할까요?",[{text:"취소"},{text:"삭제",onPress:()=>save(r,"delete")}])}/>}
        {(r.attendedAt||(r.status==="absent"&&!r.decision))&&<Btn title="출결 정정" disabled={busy} tap={()=>save(r,"undo")}/>}</View>
    </>}
  </View>)}</View>;
}
function Students(){
  const [kids,setKids]=useState<Child[]>([]);
  const [id,select]=useState("");
  const [year,setYear]=useState("");
  const [notes,setNotes]=useState<Note[]>([]);
  const [month,setMonth]=useState("");
  const load=()=>api<{children:Child[]}>("/api/v1/children").then(d=>setKids(d.children)).catch(failure);
  useEffect(()=>{void load();},[]);
  useEffect(()=>{
    if(!id)return;
    let current=true;
    api<{notes:Note[]}>("/api/v1/children/"+id+"/notes").then(d=>{if(current)setNotes(d.notes);}).catch(failure);
    return ()=>{current=false;};
  },[id]);
  const child=kids.find(c=>c.id===id);
  return child?<View style={styles.card}>
    <Btn title="원생 목록" tap={()=>{select("");setNotes([]);setMonth("");}}/>
    <Text style={{marginVertical:14,fontWeight:"800"}}>{child.name} · {ageLabel(child.birthYear)}</Text>
    <TextInput keyboardType="numeric" maxLength={4} placeholder="출생연도" style={styles.input} value={year} onChangeText={setYear}/>
    <Btn title="출생연도 저장" disabled={year.length!==4} tap={()=>api("/api/v1/children/"+id,json("PATCH",{birthYear:Number(year)})).then(load).catch(failure)}/>
    <Text style={{marginTop:15}}>수업 메모</Text>
    <View style={wrap}>{["",...new Set(notes.map(n=>n.sessionDate.slice(0,7)))].map(m=><Btn key={m} active={month===m} title={m||"전체"} tap={()=>setMonth(m)}/>)}</View>
    {notes.filter(n=>n.sessionDate.startsWith(month)).map(n=><View key={n.id} style={{marginBottom:16}}><Text style={styles.muted}>{n.sessionDate} · {n.startTime} · {n.author}</Text><Text>{n.body}</Text></View>)}
    {!notes.length&&<Text>작성된 메모가 없습니다.</Text>}
  </View>:<View style={{gap:6}}>{kids.map(c=><Btn key={c.id} title={c.name+" · "+ageLabel(c.birthYear)+" · "+(c.parentName??"")} tap={()=>{select(c.id);setYear(String(c.birthYear??""));}}/>)}</View>;
}

function Settings({session,day,reload}:{session?:Session;day?:string;reload:()=>void}){
  const [v,set]=useState({title:session?.title??"발달 태권도",startTime:session?.startTime??"14:00",endTime:session?.endTime??"14:50",
    capacity:String(session?.capacity??6),waitCapacity:String(session?.waitCapacity??1),
    bookingClosesMinutes:String(session?.bookingClosesMinutes??60),changeClosesMinutes:String(session?.changeClosesMinutes??180)});
  const [busy,lock]=useState(false);
  async function save(status:string){
    lock(true);
    try{
      await api("/api/v1/sessions"+(session?"/"+session.id:""),json(session?"PATCH":"POST",{...v,status,sessionDate:session?.sessionDate??day,
        capacity:Number(v.capacity),waitCapacity:Number(v.waitCapacity),bookingClosesMinutes:Number(v.bookingClosesMinutes),changeClosesMinutes:Number(v.changeClosesMinutes)}));
      reload();Alert.alert("수업 설정","저장했습니다.");
    }catch(e){failure(e);}finally{lock(false);}
  }
  const fields={title:"수업명",startTime:"시작 (HH:MM)",endTime:"종료 (HH:MM)",capacity:"정원 (명)",waitCapacity:"대기 (명)",bookingClosesMinutes:"신청 마감 (분 전)",changeClosesMinutes:"변경 마감 (분 전)"};
  return <View style={styles.card}><Text style={{fontWeight:"800",marginBottom:14}}>{session?"수업 수정":"수업 추가"}</Text>
    {(Object.keys(fields) as (keyof typeof v)[]).map(k=><View key={k}><Text>{fields[k]}</Text><TextInput style={styles.input} value={v[k]} onChangeText={text=>set({...v,[k]:text})}/></View>)}
    <View style={wrap}><Btn title="저장" active disabled={busy} tap={()=>save(session?.status??"open")}/>
      {session&&<><Btn disabled={busy} title={session.status==="open"?"닫기":"열기"} tap={()=>save(session.status==="open"?"closed":"open")}/>
        <Btn title="휴강" disabled={busy} tap={()=>Alert.alert("휴강 처리","보강권을 처리하고 이 수업을 닫을까요?",[{text:"취소"},{text:"휴강",onPress:()=>save("cancelled")}])}/></>}
    </View></View>;
}

function Upcoming({reload}:{reload:()=>void}){
  const [items,setItems]=useState<Session[]>([]);
  const [pending,lock]=useState(false);
  useEffect(()=>{
    let active=true;
    const range="?from="+dayInKorea()+"&to="+dayInKorea(new Date(Date.now()+7*86400000));
    api<{sessions:Session[]}>("/api/v1/sessions"+range)
      .then(data=>{if(active)setItems(data.sessions);}).catch(failure);
    return ()=>{active=false;};
  },[]);
  async function toggle(item:Session){
    lock(true);
    try {
      await api("/api/v1/sessions/"+item.id,json("PATCH",{status:item.status==="open"?"closed":"open"}));
      reload();
    }catch(e){failure(e);}finally{lock(false);}
  }
  return <View>{items.map(item=><View style={styles.card} key={item.id}>
    <View style={styles.row}><View>
      <Text style={{fontWeight:"800"}}>{item.sessionDate} · {item.startTime}</Text>
      <Text style={styles.muted}>참가 {item.confirmedCount}/{item.capacity} · 대기 {item.waitingCount}</Text>
    </View>
    {item.status==="cancelled"?<Text>휴강</Text>:<Btn disabled={pending} title={item.status==="open"?"닫기":"열기"} tap={()=>toggle(item)}/>}
    </View></View>)}</View>;
}
