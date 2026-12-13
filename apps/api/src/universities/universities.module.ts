import { Global, Module } from '@nestjs/common';
import { UniversitiesController } from './universities.controller.js';
import {
  WORLD_UNIVERSITIES_DATA_PATH_TOKEN,
  WorldUniversitiesService,
  resolveDefaultWorldUniversitiesPath,
} from './world-universities.service.js';

@Global()
@Module({
  controllers: [UniversitiesController],
  providers: [
    WorldUniversitiesService,
    {
      provide: WORLD_UNIVERSITIES_DATA_PATH_TOKEN,
      useFactory: () => resolveDefaultWorldUniversitiesPath(),
    },
  ],
  exports: [WorldUniversitiesService],
})
export class UniversitiesModule {}
