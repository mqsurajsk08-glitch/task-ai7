import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { StorageService } from './storage.service';

@ApiTags('Storage & Attachments')
@ApiBearerAuth()
@Controller('storage')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post('upload')
  @ApiOperation({ summary: 'Upload attachment to S3-compatible or local secure storage' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  upload(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
    @Query('taskId') taskId?: string,
    @Query('reportId') reportId?: string,
    @Query('folder') folder?: string,
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }
    return this.storageService.uploadFile({
      file,
      uploadedById: user.id,
      taskId,
      reportId,
      folder,
    });
  }

  @Get('files/*key')
  @ApiOperation({ summary: 'Download stored attachment' })
  async getFile(@Param('key') key: string | string[], @Res() res: Response) {
    const joined = Array.isArray(key) ? key.join('/') : key;
    const decoded = decodeURIComponent(joined);
    const { buffer, mimeType, fileName } = await this.storageService.getLocalFileStream(decoded);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.send(buffer);
  }
}
