import type { Stars } from '../../game/types';

interface Props {
  stars: Stars;
  size?: number;
}

export function StarRating({ stars, size = 36 }: Props) {
  return (
    <div className="star-rating" aria-label={`별 ${stars}개`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={i <= stars ? 'star star-full' : 'star star-empty'}
          style={{ fontSize: size }}
        >
          ★
        </span>
      ))}
    </div>
  );
}
