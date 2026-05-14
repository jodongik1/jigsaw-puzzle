const ANIMALS = [
  '고양이',
  '강아지',
  '토끼',
  '고래',
  '거북이',
  '여우',
  '늑대',
  '사자',
  '호랑이',
  '곰',
  '판다',
  '코끼리',
  '기린',
  '얼룩말',
  '캥거루',
  '코알라',
  '펭귄',
  '독수리',
  '부엉이',
  '문어',
  '돌고래',
  '상어',
  '해마',
  '나비',
  '꿀벌',
  '다람쥐',
  '햄스터',
  '족제비',
  '수달',
  '치타',
];

export function generateAnonymousNickname(rng: () => number = Math.random): string {
  const idx = Math.floor(rng() * ANIMALS.length);
  const animal = ANIMALS[idx] ?? '동물';
  const num = Math.floor(rng() * 9000) + 1000;
  return `${animal}#${num}`;
}
