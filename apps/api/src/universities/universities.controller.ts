import { Controller, Get, HttpCode, HttpStatus, Inject, Optional, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  searchUniversities,
  UniversitySearchResponseSchema,
  type UniversitySearchResponse,
} from '@erasmus/shared';
import { WorldUniversitiesService } from './world-universities.service.js';

const SearchUniversitiesQuerySchema = z.object({
  q: z.string().max(120).default(''),
  country: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

@Controller('universities')
export class UniversitiesController {
  constructor(
    @Optional()
    @Inject(WorldUniversitiesService)
    private readonly worldUniversities?: WorldUniversitiesService,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  search(@Query() rawQuery: unknown): UniversitySearchResponse {
    const parsed = SearchUniversitiesQuerySchema.safeParse(rawQuery ?? {});
    const query = parsed.success ? parsed.data.q : '';
    const country = parsed.success ? parsed.data.country : undefined;
    const limit = parsed.success ? parsed.data.limit : 20;

    const matches = this.worldUniversities
      ? this.worldUniversities.search({
          query,
          country,
          limit,
        })
      : searchUniversities(query, limit);
    return UniversitySearchResponseSchema.parse({
      items: matches.map((u) => ({
        id: u.id,
        name: u.name,
        erasmus_code: u.erasmus_code,
        city: u.city,
        country: u.country,
        domain: u.domain,
      })),
      total: matches.length,
    });
  }
}
