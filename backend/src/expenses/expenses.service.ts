import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { BusinessClock } from '../common/business-clock.service';
import { customRange, DateRange, formatDateOnly, parseDateOnly } from '../common/dates';
import { paiseToRupees, rupeesToPaise } from '../common/money';
import { TransactionService } from '../database/transaction.service';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expense.dto';
import type { Expense, ExpenseCategory } from './expense.schema';
import { ExpensesRepository } from './expenses.repository';

export interface ExpenseResponse {
  id: string;
  expenseDate: string;
  amount: number;
  category: ExpenseCategory;
  notes: string;
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly tx: TransactionService,
    private readonly clock: BusinessClock,
  ) {}

  async create(dto: CreateExpenseDto, key?: string): Promise<ExpenseResponse> {
    const data = {
      expenseDate: dto.expenseDate ? this.pastDate(dto.expenseDate) : this.clock.today(),
      amountPaise: rupeesToPaise(dto.amount),
      category: dto.category,
      notes: dto.notes ?? '',
    };
    return toResponse(await this.tx.runOnce(key, dto, (session) => this.expenses.create(data, session)));
  }

  async list(from: string, to: string): Promise<ExpenseResponse[]> {
    let range: DateRange;
    try {
      range = customRange(parseDateOnly(from), parseDateOnly(to));
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return (await this.expenses.findInRange(range)).map(toResponse);
  }

  async get(id: Types.ObjectId): Promise<ExpenseResponse> {
    return toResponse(orThrow(await this.expenses.findById(id)));
  }

  async update(id: Types.ObjectId, dto: UpdateExpenseDto): Promise<ExpenseResponse> {
    const set: Partial<Expense> = {};
    if (dto.expenseDate !== undefined) set.expenseDate = this.pastDate(dto.expenseDate);
    if (dto.amount !== undefined) set.amountPaise = rupeesToPaise(dto.amount);
    if (dto.category !== undefined) set.category = dto.category;
    if (dto.notes !== undefined) set.notes = dto.notes;
    return toResponse(orThrow(await this.expenses.updateById(id, set)));
  }

  async remove(id: Types.ObjectId): Promise<{ deleted: true }> {
    if (!(await this.expenses.deleteById(id))) throw new NotFoundException('Expense not found');
    return { deleted: true };
  }

  private pastDate(value: string): Date {
    const date = parseDateOnly(value);
    if (this.clock.isFuture(date)) throw new BadRequestException('Expense date cannot be in the future');
    return date;
  }
}

function orThrow(expense: Expense | null): Expense {
  if (!expense) throw new NotFoundException('Expense not found');
  return expense;
}

const toResponse = (e: Expense): ExpenseResponse => ({
  id: e._id.toString(),
  expenseDate: formatDateOnly(e.expenseDate),
  amount: paiseToRupees(e.amountPaise),
  category: e.category,
  notes: e.notes ?? '',
});
