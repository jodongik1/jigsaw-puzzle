import { useEffect, useState } from 'react';
import { Button } from '../common/Button';

const STORAGE_KEY = 'puzzle.onboarded.v1';

const SLIDES = [
  {
    emoji: '🧩',
    title: '직소 퍼즐에 오신 것을 환영합니다!',
    body: '관리자가 큐레이션한 이미지나 본인이 올린 사진으로 클래식 직소 퍼즐을 풀 수 있어요.',
  },
  {
    emoji: '🖱',
    title: '드래그로 옮기고 더블클릭으로 회전',
    body: '피스를 드래그하면 이동, 더블클릭으로 90° 회전, Shift+드래그로 자유 각도 회전. 휠로 줌, 빈 곳 드래그로 팬.',
  },
  {
    emoji: '🧲',
    title: '정답 근처에 놓으면 자동 흡착',
    body: '정답 위치 24px 안에 놓으면 딸깍! 회전이 0에 가까우면 자동 정렬. 인접 피스가 정답 관계로 만나면 클러스터 그룹이 됩니다.',
  },
  {
    emoji: '🏆',
    title: '랭킹 / 즐겨찾기 / 좋아요',
    body: '게임 완료 시 자동으로 일일 랭킹 등록. 마음에 드는 이미지는 ♥(좋아요) / ★(즐겨찾기) 가능. 검색에서 인기/좋아요/최신순으로 정렬!',
  },
];

export function useOnboarding(): { shouldShow: boolean; markSeen: () => void } {
  const [shouldShow, setShouldShow] = useState(false);
  useEffect(() => {
    try {
      const seen = localStorage.getItem(STORAGE_KEY);
      if (!seen) setShouldShow(true);
    } catch {
      // ignore
    }
  }, []);
  return {
    shouldShow,
    markSeen() {
      try {
        localStorage.setItem(STORAGE_KEY, '1');
      } catch {
        // ignore
      }
      setShouldShow(false);
    },
  };
}

interface Props {
  onClose: () => void;
}

export function OnboardingOverlay({ onClose }: Props) {
  const [idx, setIdx] = useState(0);
  const isLast = idx === SLIDES.length - 1;
  const slide = SLIDES[idx]!;

  return (
    <div className="onboarding-backdrop">
      <div className="onboarding-card">
        <button className="onboarding-close" onClick={onClose} type="button" aria-label="닫기">
          ✕
        </button>
        <div className="onboarding-emoji">{slide.emoji}</div>
        <h2 className="onboarding-title">{slide.title}</h2>
        <p className="onboarding-body">{slide.body}</p>
        <div className="onboarding-dots">
          {SLIDES.map((_, i) => (
            <span key={i} className={`onboarding-dot ${i === idx ? 'active' : ''}`} />
          ))}
        </div>
        <div className="onboarding-actions">
          {idx > 0 && (
            <Button variant="outline" onClick={() => setIdx((n) => n - 1)}>
              이전
            </Button>
          )}
          {isLast ? (
            <Button variant="primary" onClick={onClose}>
              시작하기 🎉
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setIdx((n) => n + 1)}>
              다음
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
