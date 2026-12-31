import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    slug: z.string().optional(),
    oldSlug: z.string().optional(),
    cover: z.string().optional(),
    thumb: z.string().optional(), // blog index tile, when it should differ from the cover (which is the social share image)
    excerpt: z.string().optional(),
    unlisted: z.boolean().default(false), // reachable by URL only: off the blog index, sitemap, prev/next and search engines
    mediaAnchor: z.enum(['passage', 'near']).default('passage'), // 'near' puts margin media beside the paragraph just before it (charts)
    emphasis: z.enum(['underline', 'large']).default('underline'), // how <mark> looks: pen underline, or larger type set off by space, indented above phone width (for whole-paragraph marks)
  }),
});

const testimonials = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/testimonials' }),
  schema: z.object({
    title: z.string(),
    person: z.string(),
    role: z.string(),
    personLink: z.string().optional(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    oldSlug: z.string().optional(),
    image: z.string().optional(),
    focus: z.string().optional(),
    excerpt: z.string(),
  }),
});

const art = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/art' }),
  schema: z.object({
    title: z.string(),
    shortTitle: z.string().optional(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    cover: z.string().optional(),
    order: z.number(),
    oldUrl: z.string().optional(),
    mode: z.enum(['blog', 'cols', 'center']).optional(), // override auto layout detection
  }),
});

const music = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/music' }),
  schema: z.object({
    title: z.string(),
    shortTitle: z.string().optional(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    cover: z.string().optional(),
    order: z.number(),
    oldUrl: z.string().optional(),
  }),
});

export const collections = { blog, testimonials, art, music };
