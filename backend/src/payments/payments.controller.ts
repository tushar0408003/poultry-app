import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query } from '@nestjs/common';
import { Types } from 'mongoose';
import { PaginationQueryDto } from '../common/pagination.dto';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { AllocatePaymentDto, CreatePaymentDto, ListPaymentsQueryDto, UpdatePaymentDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Post()
  create(@Body() dto: CreatePaymentDto, @Headers('idempotency-key') key?: string) {
    return this.service.create(dto, key);
  }

  @Post('allocate')
  allocate(@Body() dto: AllocatePaymentDto, @Headers('idempotency-key') key?: string) {
    return this.service.allocate(dto, key);
  }

  @Get()
  list(@Query() query: ListPaymentsQueryDto) {
    return this.service.list(query);
  }

  // Declared before ':saleId' so "customer" is not parsed as a sale id.
  @Get('customer/:customerId')
  listByCustomer(
    @Param('customerId', ParseObjectIdPipe) customerId: Types.ObjectId,
    @Query() page: PaginationQueryDto,
  ) {
    return this.service.listByCustomer(customerId, page);
  }

  // Declared before ':saleId' too.
  @Get('receipt/:id')
  getReceipt(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.service.getReceipt(id);
  }

  @Get(':saleId')
  listBySale(@Param('saleId', ParseObjectIdPipe) saleId: Types.ObjectId) {
    return this.service.listBySale(saleId);
  }

  @Patch(':id')
  update(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: UpdatePaymentDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    return this.service.remove(id);
  }
}
