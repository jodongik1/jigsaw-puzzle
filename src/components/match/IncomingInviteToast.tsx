import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../common/Button';
import {
  useMatchSocket,
  useMatchSocketMessage,
} from '../../contexts/MatchSocketContext';
import type { ApiUser, PieceCountPreset } from '../../../shared/api-types';

interface IncomingInvite {
  matchId: string;
  from: ApiUser;
  imageId: string;
  pieceCount: PieceCountPreset;
  expiresAt: string;
}

export function IncomingInviteToast() {
  const { send } = useMatchSocket();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<IncomingInvite | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);

  useMatchSocketMessage('invite-received', (msg) => {
    setInvite({
      matchId: msg.matchId,
      from: msg.from,
      imageId: msg.imageId,
      pieceCount: msg.pieceCount,
      expiresAt: msg.expiresAt,
    });
  });

  useMatchSocketMessage('match-start', (msg) => {
    setInvite(null);
    navigate(`/match/play/${msg.matchId}`);
  });

  useMatchSocketMessage('invite-result', (msg) => {
    if (invite && invite.matchId === msg.matchId) setInvite(null);
  });

  useEffect(() => {
    if (!invite) return;
    const expiresMs = new Date(invite.expiresAt).getTime();
    const tick = () => {
      const remain = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
      setSecondsLeft(remain);
      if (remain === 0) setInvite(null);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [invite]);

  if (!invite) return null;

  function handleAccept() {
    if (!invite) return;
    send({ type: 'accept', matchId: invite.matchId });
  }

  function handleReject() {
    if (!invite) return;
    send({ type: 'reject', matchId: invite.matchId });
    setInvite(null);
  }

  return (
    <div className="invite-toast">
      <div className="invite-toast-head">
        <strong>{invite.from.displayName}</strong> 님이 매치를 신청했어요!
        <span className="invite-countdown">{secondsLeft}초</span>
      </div>
      <div className="invite-toast-body">
        <img src={`/api/v1/images/${invite.imageId}/file`} alt="" />
        <div>
          <div className="invite-piece-count">{invite.pieceCount}피스</div>
          <div className="invite-actions">
            <Button variant="primary" onClick={handleAccept}>
              수락
            </Button>
            <Button variant="ghost" onClick={handleReject}>
              거절
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
