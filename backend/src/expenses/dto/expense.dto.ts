import { PartialType } from '@nestjs/mapped-types';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsDateOnly, IsRupees } from '../../common/validators';
import { ExpenseCategory } from '../expense.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateExpenseDto {
  @IsRupees(0.01)
  amount: number;

  @IsEnum(ExpenseCategory, { message: 'Category must be FEED, TRANSPORT, WAGES or OTHER' })
  category: ExpenseCategory;

  /** Defaults to today (business timezone). */
  @IsOptional()
  @IsDateOnly()
  expenseDate?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateExpenseDto extends PartialType(CreateExpenseDto) {}
