import { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import {dayInKorea} from "../../../shared/attendance";
import { api, json } from "../api/client";
import { colors, styles } from "../theme";
import type { Child, Session } from "../types";

export function ScheduleScreen({ child }: { child?: Child }) {
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),15000);return ()=>clearInterval(timer);},[]);
  const [mode,setMode]=useState("regular");
  const [sessions, setSessions] = useState<Session[]>([]), [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => { if (!child) return; setRefreshing(true); try { const from = dayInKorea(), toDate = new Date(Date.now()+7*86400000), to=dayInKorea(toDate); const data = await api<{ sessions: Session[] }>(`/api/v1/sessions?from=${from}&to=${to}&childId=${child.id}`); setSessions(data.sessions); } catch (error) { Alert.alert("시간표", error instanceof Error ? error.message : "불러오지 못했습니다."); } finally { setRefreshing(false); } }, [child]);
  useEffect(() => { const timer=setTimeout(load,0); return ()=>clearTimeout(timer); }, [load]);
  function label(item: Session) { if (item.myStatus === "confirmed") return "참가 완료"; if (item.myStatus === "waiting") return item.waitCapacity===1?"대기 1번":"대기"; if(item.status!=="open"||Date.parse(item.sessionDate+"T"+item.startTime+":00+09:00")-now<=item.bookingClosesMinutes*60000)return "신청 마감"; if (Number(item.confirmedCount)<item.capacity) return "참가"; if (Number(item.waitingCount)<item.waitCapacity) return "대기 신청"; return "만석"; }
  async function action(item: Session) { if (!child || ["만석","신청 마감"].includes(label(item))) return; try { if(item.myReservationId && item.myBookingType==="fixed"){
    Alert.alert("결석 신청","사유를 선택해 주세요.",["개인 사정","질병","취소"].map((text,i)=>({text,onPress:async()=>{
      if(i===2)return;
      try{await api("/api/v1/absences",json("POST",{reservationId:item.myReservationId,reasonCode:i?"sick":"personal"}));await load();}
      catch(e){Alert.alert("결석",e instanceof Error?e.message:"다시 시도해 주세요.");}
    }})));return;
  } if (item.myReservationId) await api(`/api/v1/reservations/${item.myReservationId}`, json("DELETE")); else await api("/api/v1/reservations", json("POST", { sessionId:item.id, childId:child.id, bookingType:mode })); await load(); } catch (error) { Alert.alert("예약", error instanceof Error ? error.message : "처리하지 못했습니다."); } }
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}><Text style={styles.eyebrow}>CLASS SCHEDULE</Text><Text style={styles.title}>수업 시간표</Text><Text style={[styles.muted,{marginVertical:12}]}>{sessions.every(s=>s.capacity===6&&s.waitCapacity===1&&s.bookingClosesMinutes===60)?"정원 6명 · 대기 1명 · 신청은 1시간 전까지":"수업별 정원과 마감 시간을 확인해 주세요."}</Text><View style={styles.row}>{["regular","makeup"].map(m=><TouchableOpacity key={m} onPress={()=>setMode(m)} style={[styles.button,{marginBottom:12,backgroundColor:mode===m?colors.ink:colors.muted}]}><Text style={styles.buttonText}>{m==="regular"?"일반 신청":"보강 신청"}</Text></TouchableOpacity>)}</View>{sessions.map((item) => <View style={[styles.card, styles.row]} key={item.id}><View><Text style={{fontSize:20,fontWeight:"800"}}>{item.startTime}</Text><Text style={styles.muted}>{item.sessionDate}</Text></View><View style={{flex:1}}><Text style={{fontWeight:"700"}}>{item.title} {item.myBookingType==="makeup"&&"· 보강수업"}</Text><Text style={styles.muted}>{item.confirmedCount}/{item.capacity}명 · 대기 {item.waitingCount} · {item.bookingClosesMinutes}분 전 마감</Text></View><TouchableOpacity style={[styles.button,{minHeight:42,backgroundColor:item.myStatus?colors.green:colors.orange,opacity:["만석","신청 마감"].includes(label(item))?.45:1}]} disabled={["만석","신청 마감"].includes(label(item))} onPress={()=>action(item)}><Text style={styles.buttonText}>{label(item)}</Text></TouchableOpacity></View>)}</ScrollView>;
}
