import { Module } from '@nestjs/common';
import { CitiesController } from './cities.controller.js';
import {
  CITY_PHOTO_FETCH_TOKEN,
  CITY_PHOTO_STORAGE_DIR_TOKEN,
  CityPhotoService,
  resolveDefaultCityPhotosDir,
} from './city-photo.service.js';

@Module({
  controllers: [CitiesController],
  providers: [
    CityPhotoService,
    {
      provide: CITY_PHOTO_FETCH_TOKEN,
      useValue: (url: string, init?: RequestInit) => fetch(url, init),
    },
    {
      provide: CITY_PHOTO_STORAGE_DIR_TOKEN,
      useFactory: () => resolveDefaultCityPhotosDir(),
    },
  ],
  exports: [CityPhotoService],
})
export class CitiesModule {}
