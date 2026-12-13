import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Query,
} from '@nestjs/common';
import {
  CityPhotoQuerySchema,
  type CityPhotoResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import { CityPhotoService } from './city-photo.service.js';

@Controller('cities')
export class CitiesController {
  constructor(
    @Inject(CityPhotoService)
    private readonly cityPhotoService: CityPhotoService,
  ) {}

  @Get('photo')
  @HttpCode(HttpStatus.OK)
  async getCityPhoto(
    @Query('city') rawCity?: string,
  ): Promise<CityPhotoResponse> {
    const parsed = CityPhotoQuerySchema.safeParse({ city: rawCity ?? '' });
    if (!parsed.success) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'A valid city query parameter is required.',
      );
    }

    return this.cityPhotoService.getCityPhoto(parsed.data.city);
  }
}
