"use client";
import {useState,useEffect,useCallback} from "react";
import {api,json} from "../lib/api";
import type {Session,Child} from "../types";
import {ageLabel,dayInKorea,endDay,sessionOptions,canSchedule,label,type Action,type Row,type Note} from "../../shared/attendance";

type Notify=(text:string,tone?:"success"|"error")=>void;
function message(error:unknown){return error instanceof Error?error.message:"다시 시도해 주세요.";}

export function Attendance({notify}:{notify:Notify}) {
  const [date,setDate]=useState(dayInKorea());
  const [sessions,setSessions]=useState<Session[]>([]);
  const [selection,setSelection]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let current=true;
    api<{sessions:Session[]}>("/api/v1/sessions?from="+date+"&to="+date)
      .then(d=>{if(current)setSessions(d.sessions.filter(s=>s.status!=="cancelled"));})
      .catch(e=>notify(message(e),"error"));
    return ()=>{current=false;};
  },[date,notify,revision]);
  const active=sessions.find(s=>s.id===selection)??sessions[0];
  return <section className="card register">
    <header><h2>수업 출석부</h2>
      <input aria-label="수업 날짜" type="date" value={date} onChange={e=>{if(e.target.value){setDate(e.target.value);setSessions([]);setSelection("");}}}/>
      <button onClick={()=>{setDate(dayInKorea());setSessions([]);setRevision(n=>n+1);}}>오늘</button></header>
    <nav>{sessions.map(s=><button key={s.id} aria-pressed={s===active} onClick={()=>setSelection(s.id)}>{s.startTime}</button>)}</nav>
    {active?<><h3>{active.title} · {active.startTime}–{active.endTime}</h3>
      <Roster key={active.id} session={active} notify={notify} reload={()=>setRevision(n=>n+1)}/></>:<p>표시할 수업이 없습니다.</p>}
  </section>;
}

export function Roster({session,notify,reload}:{session:Session;notify:Notify;reload:()=>void}) {
  const [rows,setRows]=useState<Row[]>([]);
  const [busy,setBusy]=useState(false);
  const [menu,setMenu]=useState("");
  const [detail,setDetail]=useState("");
  const [choose,setChoose]=useState(false);
  const [memo,setMemo]=useState("");
  const base="/api/v1/sessions/"+session.id;
  const load=useCallback(async()=>{
    const response=await api<{roster:Row[]}>(base+"/roster");
    setRows(response.roster);
  },[base]);
  useEffect(()=>{const timer=setTimeout(()=>load().catch(e=>notify(message(e),"error")),0);return ()=>clearTimeout(timer);},[load,notify]);
  const row=rows.find(r=>r.id===detail);
  function open(r:Row,schedule=false) {
    setDetail(r.id);setMemo(r.memo??"");setMenu("");setChoose(schedule);
  }
  async function save(r:Row,action:Action|"note"|"removeNote",targetSessionId?:string) {
    if(busy)return;
    if(detail && action!=="note" && action!=="removeNote" && memo!==(r.memo??"")){
      notify("작성 중인 수업 메모를 먼저 저장해 주세요.","error");return;
    }
    setBusy(true);
    try{
      if(action==="note"||action==="removeNote"){
        await api(base+"/notes",json(action==="note"?"PUT":"DELETE",{reservationId:r.id,body:memo,version:r.memoVersion??0}));
        await load(); notify(action==="note"?"수업 메모를 저장했습니다.":"메모를 삭제했습니다.");
      }else{
        const data=await api<{roster:Row[]}>(base+"/roster",json("PATCH",{reservationId:r.id,action,targetSessionId}));
        setRows(data.roster);notify(action==="schedule"?"보강 예약 완료":action==="present"?"출석 완료":"출결을 반영했습니다.");
        reload();
      }
      setDetail("");setMenu("");
    }catch(e){notify(message(e),"error");}
    finally{setBusy(false);}
  }
  return <div className="register-list">
    <p>출석 {rows.filter(r=>r.attendedAt).length} · 확정 {rows.filter(r=>r.status==="confirmed").length}/{session.capacity}명 · 대기 {rows.filter(r=>r.status==="waiting").length}명</p>
    {rows.map(r=><article key={r.id}>
      <div className="pupil">
        <button className="identity" disabled={r.status==="waiting"||busy} onClick={()=>open(r)}>
          <strong>{r.childName}</strong> <small>{ageLabel(r.birthYear)}</small>
          {r.bookingType==="makeup"&&<em>보강수업</em>}
          {r.originDate&&<small> {r.originDate} 수업분</small>}
        </button>
        {r.status==="confirmed"&&!r.attendedAt?<div>
          <button disabled={busy||session.sessionDate>dayInKorea()} className="present" onClick={()=>save(r,"present")}>출석</button>
          <button disabled={busy} aria-expanded={menu===r.id} onClick={()=>setMenu(menu===r.id?"":r.id)}>결석</button>
        </div>:<span>{label(r)}</span>}
      </div>
      {menu===r.id&&<nav>
        <button disabled={busy} onClick={()=>save(r,"absent")}>결석</button>
        {r.bookingType!=="makeup"&&<>
          <button disabled={busy} onClick={()=>save(r,"pending")}>보강 일정 미정</button>
          <button disabled={busy} onClick={()=>open(r,true)}>보강 예약 완료</button>
        </>}
      </nav>}
    </article>)}
    {!rows.length&&<p>명단이 비어 있습니다.</p>}
    {row&&<div className="modal-backdrop"><section role="dialog" aria-label="수업 상세" className="card modal">
      <button className="modal-close" aria-label="닫기" disabled={busy} onClick={()=>{if(memo===(row.memo??"")||confirm("저장하지 않은 메모를 닫을까요?"))setDetail("");}}>×</button>
      <h2>{row.childName} <small>{ageLabel(row.birthYear)}</small></h2>
      <p>{session.sessionDate} · {session.startTime} · {label(row)}</p>
      {canSchedule(row)&&(choose?<Choose session={session} row={row} busy={busy} notify={notify} pick={id=>save(row,"schedule",id)}/>:<button onClick={()=>setChoose(true)}>보강 날짜 정하기</button>)}
      <label>수업 메모<textarea disabled={busy} value={memo} maxLength={3000} rows={4} onChange={e=>setMemo(e.target.value)} /></label>
      <nav><button className="present" disabled={busy||!memo.trim()} onClick={()=>save(row,"note")}>메모 저장</button>
        {row.memo&&<button disabled={busy} onClick={()=>confirm("이 메모를 삭제할까요?")&&save(row,"removeNote")}>메모 삭제</button>}
        {(row.attendedAt||(row.status==="absent"&&!row.decision))&&<button disabled={busy} onClick={()=>save(row,"undo")}>출결 정정</button>}
      </nav>
    </section></div>}
  </div>;
}

function Choose({session,row,busy,notify,pick}:{session:Session;row:Row;busy:boolean;notify:Notify;pick:(id:string)=>void}) {
  const [items,setItems]=useState<Session[]|null>(null);
  const [date,setDate]=useState("");
  useEffect(()=>{
    const from=dayInKorea(),to=endDay(session.sessionDate);
    api<{sessions:Session[]}>("/api/v1/sessions?from="+from+"&to="+to+"&childId="+row.childId)
      .then(d=>setItems(sessionOptions(d.sessions,session.id))).catch(e=>notify(message(e),"error"));
  },[session.id,session.sessionDate,row.childId,notify]);
  return <section><label>보강 날짜<select value={date} onChange={e=>setDate(e.target.value)}>
    <option value="">{!items?"조회 중":items.length?"날짜 선택":"예약 가능한 수업이 없습니다"}</option>
    {[...new Set(items?.map(s=>s.sessionDate))].map(d=><option key={d}>{d}</option>)}
  </select></label>
  {date&&<><small>시간을 누르면 바로 예약됩니다.</small><nav>{items?.filter(s=>s.sessionDate===date).map(s=>
    <button key={s.id} disabled={busy} onClick={()=>pick(s.id)}>{s.startTime} · {s.capacity-s.confirmedCount}석</button>)}</nav></>}</section>;
}

export function Students({notify}:{notify:Notify}){
  const [kids,setKids]=useState<Child[]>([]);
  const [selected,select]=useState("");
  const [notes,setNotes]=useState<Note[]>([]);
  const [month,setMonth]=useState("");
  const [filter,setFilter]=useState("");
  const load=useCallback(()=>api<{children:Child[]}>("/api/v1/children").then(d=>setKids(d.children)).catch(e=>notify(message(e),"error")),[notify]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    if(!selected)return;
    let current=true;
    api<{notes:Note[]}>("/api/v1/children/"+selected+"/notes").then(d=>{if(current)setNotes(d.notes);}).catch(e=>notify(message(e),"error"));
    return ()=>{current=false;};
  },[selected,notify]);
  const child=kids.find(c=>c.id===selected);
  const visible=notes.filter(n=>n.sessionDate.startsWith(month));
  return <div className="admin-layout"><section className="card register">
    <h2>원생 목록</h2><input placeholder="이름 검색" aria-label="이름 검색" value={filter} onChange={e=>setFilter(e.target.value)}/>
    {kids.filter(c=>c.name.includes(filter)).map(c=><button className="student" key={c.id} aria-pressed={c===child} onClick={()=>{
      if(c.id!==selected){setNotes([]);select(c.id);setMonth("");}
    }}>{c.name} <small>{ageLabel(c.birthYear)} · {c.parentName}</small></button>)}
  </section><section className="card register">
    {!child?<p>원생을 선택해 수업 메모를 확인하세요.</p>:<>
      <h2>{child.name} · 수업 메모</h2>
      <form className="inline-field" key={child.id} onSubmit={async e=>{
        e.preventDefault();
        const year=Number(new FormData(e.currentTarget).get("birthYear"));
        try{await api("/api/v1/children/"+child.id,json("PATCH",{birthYear:year}));await load();notify("출생연도를 저장했습니다.");}
        catch(err){notify(message(err),"error");}
      }}>
        <input name="birthYear" aria-label="출생연도" placeholder="출생연도" type="number" defaultValue={child.birthYear??""} min="1900" max={dayInKorea().slice(0,4)} required/>
        <button>출생연도 저장</button>
      </form>
      <nav><input type="month" aria-label="메모 월" value={month} onChange={e=>setMonth(e.target.value)}/><button onClick={()=>setMonth("")}>전체</button></nav>
      {visible.map(n=><article key={n.id}><strong>{n.sessionDate} · {n.startTime}</strong> <small>{n.bookingType==="makeup"?"보강수업 · ":""}{n.author}</small><p style={{whiteSpace:"pre-wrap"}}>{n.body}</p></article>)}
      {!visible.length&&<p>해당 기간에 작성된 메모가 없습니다.</p>}
    </>}
  </section></div>;
}
