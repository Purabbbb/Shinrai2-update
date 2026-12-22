export type CampusImageSlot =
  | 'hero'
  | 'tall-report'
  | 'tall-assistant'
  | 'tall-lostfound'
  | 'feature-kb'
  | 'feature-sla'
  | 'feature-community'
  | 'gallery-admin'
  | 'gallery-library'
  | 'gallery-hostel'
  | 'gallery-auditorium'
  | 'gallery-academic';

export interface CampusImageItem {
  id: CampusImageSlot;
  group: 'hero' | 'tall' | 'feature' | 'gallery';
  src: string;
  srcSet?: string;
  width: number;
  height: number;
  recommendedSize: string;
  alt: string;
  caption: string;
  credit: string;
  blurDataUrl: string;
  fallback: boolean;
}

const NAVY_SKY_BLUR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 10"><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#DCE6F5"/><stop offset="100%" stop-color="#0F2447"/></linearGradient><rect width="16" height="10" fill="url(#g)"/></svg>'
  );

export const CAMPUS_IMAGES: Record<CampusImageSlot, CampusImageItem> = {
  hero: {
    id: 'hero',
    group: 'hero',
    src: '/campus/mru-gate.jpg',
    width: 1200,
    height: 900,
    recommendedSize: '1800x1100 landscape (WebP/AVIF 480/960/1600w)',
    alt: 'Main entrance gate of Manav Rachna Educational Institutions with the campus building behind it',
    caption: 'Manav Rachna main campus entrance',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'tall-report': {
    id: 'tall-report',
    group: 'tall',
    src: '/campus/mru-building.jpg',
    width: 900,
    height: 1200,
    recommendedSize: '900x1200 (3:4 portrait)',
    alt: 'Manav Rachna academic building facade with central arched portico',
    caption: 'Academic blocks and main campus building',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'tall-assistant': {
    id: 'tall-assistant',
    group: 'tall',
    src: '/campus/mru-library.jpg',
    width: 900,
    height: 1200,
    recommendedSize: '900x1200 (3:4 portrait)',
    alt: 'Students collaborating at study tables inside the Manav Rachna Central Library',
    caption: 'Central Library and student study wing',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'tall-lostfound': {
    id: 'tall-lostfound',
    group: 'tall',
    src: '/campus/mru-lounge.jpg',
    width: 900,
    height: 1200,
    recommendedSize: '900x1200 (3:4 portrait)',
    alt: 'Students relaxing and working in the Manav Rachna campus student lounge',
    caption: 'Student lounge and campus services hub',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'feature-kb': {
    id: 'feature-kb',
    group: 'feature',
    src: '/campus/mru-classroom.jpg',
    width: 1200,
    height: 900,
    recommendedSize: '1200x900 (4:3)',
    alt: 'Faculty member guiding students inside a Manav Rachna classroom',
    caption: 'Interactive classroom and faculty mentoring',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'feature-sla': {
    id: 'feature-sla',
    group: 'feature',
    src: '/campus/mru-seminar.jpg',
    width: 1200,
    height: 900,
    recommendedSize: '1200x900 (4:3)',
    alt: 'Tiered lecture hall with students and faculty presenter at Manav Rachna',
    caption: 'Lecture halls and departmental academic wings',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'feature-community': {
    id: 'feature-community',
    group: 'feature',
    src: '/campus/mru-lounge.jpg',
    width: 1200,
    height: 900,
    recommendedSize: '1200x900 (4:3)',
    alt: 'Student collaboration lounge at Manav Rachna University',
    caption: 'Student lounge and campus community hub',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'gallery-admin': {
    id: 'gallery-admin',
    group: 'gallery',
    src: '/campus/mru-building.jpg',
    width: 1600,
    height: 1000,
    recommendedSize: '1600x1000 (16:10)',
    alt: 'Manav Rachna main academic and administrative building',
    caption: 'Admin and Academic Wing: admissions, ID cards, and ERP support',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'gallery-library': {
    id: 'gallery-library',
    group: 'gallery',
    src: '/campus/mru-library.jpg',
    width: 960,
    height: 960,
    recommendedSize: '960x960 (1:1)',
    alt: 'Students studying in the Manav Rachna Central Library',
    caption: 'Central Library: quiet study rooms, Wi-Fi, and lost item desk',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'gallery-hostel': {
    id: 'gallery-hostel',
    group: 'gallery',
    src: '/campus/mru-lounge.jpg',
    width: 960,
    height: 960,
    recommendedSize: '960x960 (1:1)',
    alt: 'Manav Rachna indoor student common lounge',
    caption: 'Student Common Lounge: collaboration, seating, and campus Wi-Fi',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'gallery-auditorium': {
    id: 'gallery-auditorium',
    group: 'gallery',
    src: '/campus/mru-seminar.jpg',
    width: 960,
    height: 960,
    recommendedSize: '960x960 (1:1)',
    alt: 'Tiered seminar and moot hall at Manav Rachna',
    caption: 'Seminar & Lecture Halls: AV, projection, and classroom support',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
  'gallery-academic': {
    id: 'gallery-academic',
    group: 'gallery',
    src: '/campus/mru-classroom.jpg',
    width: 960,
    height: 960,
    recommendedSize: '960x960 (1:1)',
    alt: 'Classroom session at Manav Rachna University',
    caption: 'G, H, I, J, K, L, M & N Blocks: classrooms, smart boards, and labs',
    credit: 'Supplied by university project owner',
    blurDataUrl: NAVY_SKY_BLUR,
    fallback: false,
  },
};

export const CAMPUS_GALLERY_ITEMS: CampusImageItem[] = [
  CAMPUS_IMAGES['gallery-admin'],
  CAMPUS_IMAGES['gallery-library'],
  CAMPUS_IMAGES['gallery-hostel'],
  CAMPUS_IMAGES['gallery-auditorium'],
  CAMPUS_IMAGES['gallery-academic'],
];

export function getMissingCampusPhotoSlots(): CampusImageItem[] {
  return Object.values(CAMPUS_IMAGES).filter((item) => item.fallback);
}
