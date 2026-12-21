import { changed, guard, stmt } from "./atomic";

export const starts = "julianday(s.session_date||'T'||s.start_time||':00+09:00')";
export const bookable = "s.status='open' AND " + starts + " > julianday('now') + s.booking_closes_minutes/1440.0";
export const unrestricted = `NOT EXISTS(SELECT 1 FROM restrictions x WHERE x.child_id=c.id
  AND x.active=1 AND (x.session_id IS NULL OR x.session_id=s.id))`;
export const noOverlap = `NOT EXISTS(SELECT 1 FROM reservations b JOIN class_sessions other ON other.id=b.session_id
  WHERE b.child_id=c.id AND b.status IN ('confirmed','waiting') AND other.session_date=s.session_date
  AND other.start_time<s.end_time AND s.start_time<other.end_time)`;
export const seats = "(SELECT count(*) FROM reservations r WHERE r.session_id=s.id AND r.status='confirmed')";
export const queue = "(SELECT count(*) FROM reservations r WHERE r.session_id=s.id AND r.status='waiting')";

// A confirmed spot and a waitlist entry both hold the ticket exclusively.
export function claimSeat(reservation: string, session: string, child: string, ticket?: string, confirmedOnly = false) {
  const free = seats + "<s.capacity AND " + queue + "=0";
  const statements = [
    stmt(`INSERT INTO reservations(id,session_id,child_id,session_date,start_time,booking_type,status,wait_position)
      SELECT ?,s.id,c.id,s.session_date,s.start_time,?,
        CASE WHEN ${free} THEN 'confirmed' ELSE 'waiting' END,
        CASE WHEN ${free} THEN NULL ELSE ${queue}+1 END
      FROM class_sessions s JOIN children c ON c.id=? AND c.status='active'
      WHERE s.id=? AND ${bookable} AND ${unrestricted} AND ${noOverlap}
      AND ((${free}) OR (?=1 AND ${queue}<s.wait_capacity))`,
      reservation, ticket ? "makeup" : "regular", child, session, confirmedOnly ? 0 : 1),
    changed(),
  ];
  if (ticket) statements.push(
    stmt(`UPDATE makeup_tickets SET status='reserved',used_reservation_id=?,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND child_id=? AND status='available' AND julianday(expires_at)>julianday('now')
      AND julianday(expires_at)>=(SELECT ${starts} FROM class_sessions s WHERE s.id=?)`,
      reservation, ticket, child, session), changed());
  return statements;
}

export function promote(session: string) {
  return stmt(`UPDATE reservations SET status='confirmed',wait_position=NULL,updated_at=CURRENT_TIMESTAMP WHERE id IN (
    SELECT w.id FROM reservations w JOIN class_sessions s ON w.session_id=s.id JOIN children c ON c.id=w.child_id
    WHERE s.id=? AND w.status='waiting' AND c.status='active' AND ${bookable} AND ${unrestricted}
    ORDER BY w.created_at,w.rowid LIMIT (SELECT max(0,s.capacity-${seats}) FROM class_sessions s WHERE s.id=?)
  ) RETURNING child_id`,session,session);
}

export function validSession(session: string) {
  return guard(`EXISTS(SELECT 1 FROM class_sessions s WHERE s.id=? AND s.status<>'cancelled')`, session);
}
