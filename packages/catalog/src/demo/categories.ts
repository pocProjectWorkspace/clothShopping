import type { Category, SizeChart } from '../types.js';

const womenSizes = ['S', 'M', 'L', 'XL', 'XXL'];
const menSizes = ['S', 'M', 'L', 'XL', 'XXL'];
const kidsSizes = ['2-3Y', '4-5Y', '6-7Y', '8-9Y'];

const womenChart: SizeChart = {
  unit: 'cm',
  columns: ['Bust', 'Waist', 'Hip'],
  rows: [
    { size: 'S', values: [86, 70, 94] },
    { size: 'M', values: [91, 75, 99] },
    { size: 'L', values: [96, 80, 104] },
    { size: 'XL', values: [102, 86, 110] },
    { size: 'XXL', values: [108, 92, 116] },
  ],
};

const menChart: SizeChart = {
  unit: 'cm',
  columns: ['Chest', 'Waist', 'Length'],
  rows: [
    { size: 'S', values: [96, 78, 72] },
    { size: 'M', values: [101, 83, 74] },
    { size: 'L', values: [106, 88, 76] },
    { size: 'XL', values: [112, 94, 78] },
    { size: 'XXL', values: [118, 100, 80] },
  ],
};

const kidsChart: SizeChart = {
  unit: 'cm',
  columns: ['Height', 'Chest'],
  rows: [
    { size: '2-3Y', values: [98, 54] },
    { size: '4-5Y', values: [110, 58] },
    { size: '6-7Y', values: [122, 62] },
    { size: '8-9Y', values: [134, 66] },
  ],
};

export const demoCategories: Category[] = [
  {
    id: 'cat-kurtis',
    slug: 'kurtis',
    name: 'Kurtis',
    position: 1,
    image: '/demo/cat-kurtis.svg',
    attributeSet: ['fabric', 'fit', 'pattern', 'colour'],
    sizes: womenSizes,
    sizeChart: womenChart,
  },
  {
    id: 'cat-men',
    slug: 'men',
    name: 'Men',
    position: 2,
    image: '/demo/cat-men.svg',
    attributeSet: ['fabric', 'fit', 'pattern', 'colour'],
    sizes: menSizes,
    sizeChart: menChart,
  },
  {
    id: 'cat-sarees',
    slug: 'sarees',
    name: 'Sarees',
    position: 3,
    image: '/demo/cat-sarees.svg',
    attributeSet: ['fabric', 'pattern', 'colour', 'occasion'],
    sizes: ['Free size'],
  },
  {
    id: 'cat-co-ords',
    slug: 'co-ords',
    name: 'Co-ords',
    position: 4,
    image: '/demo/cat-co-ords.svg',
    attributeSet: ['fabric', 'fit', 'colour'],
    sizes: womenSizes,
    sizeChart: womenChart,
  },
  {
    id: 'cat-street',
    slug: 'street',
    name: 'Street',
    position: 5,
    image: '/demo/cat-street.svg',
    attributeSet: ['fabric', 'fit', 'colour'],
    sizes: menSizes,
    sizeChart: menChart,
  },
  {
    id: 'cat-dresses',
    slug: 'dresses',
    name: 'Dresses',
    position: 6,
    image: '/demo/cat-dresses.svg',
    attributeSet: ['fabric', 'fit', 'length', 'colour'],
    sizes: womenSizes,
    sizeChart: womenChart,
  },
  {
    id: 'cat-kids',
    slug: 'kids',
    name: 'Kids',
    position: 7,
    image: '/demo/cat-kids.svg',
    attributeSet: ['fabric', 'pattern', 'colour'],
    sizes: kidsSizes,
    sizeChart: kidsChart,
  },
  {
    id: 'cat-lounge',
    slug: 'lounge',
    name: 'Lounge',
    position: 8,
    image: '/demo/cat-lounge.svg',
    attributeSet: ['fabric', 'fit', 'colour'],
    sizes: womenSizes,
    sizeChart: womenChart,
  },
];
