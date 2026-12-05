import { BadRequestException, Body, Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Permissions } from '../common/decorators';
import { StorageService } from './storage.service';

export const IMAGE_FOLDERS = ['product', 'category', 'brand', 'banner', 'content'] as const;

class UploadImageBody {
  @ApiProperty({ enum: IMAGE_FOLDERS, description: 'Where the image is used; becomes the storage folder' })
  @IsIn(IMAGE_FOLDERS as readonly string[])
  kind!: (typeof IMAGE_FOLDERS)[number];
}

@ApiTags('Admin · Uploads')
@ApiBearerAuth()
@Controller('admin/uploads')
export class UploadsController {
  constructor(private readonly storage: StorageService) {}

  @Post('image')
  @Permissions('uploads:create')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: { file: { type: 'string', format: 'binary' }, kind: { type: 'string', enum: [...IMAGE_FOLDERS] } },
    },
  })
  async uploadImage(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: UploadImageBody) {
    if (!file) throw new BadRequestException('Attach an image in the "file" field');
    const stored = await this.storage.save(file.buffer, {
      folder: body.kind,
      visibility: 'public',
      allow: 'image',
      originalName: file.originalname,
    });
    return { url: stored.url, size: stored.size, mimeType: stored.mimeType };
  }
}
