"use client";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PostSchedulePickerProps } from "./types";
import { CalendarClock, Clock3 } from "lucide-react";

function parseLocalDate(value: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function toLocalInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function PostSchedulePicker({ value, onChange, disabled = false }: PostSchedulePickerProps) {
  const selectedDate = parseLocalDate(value);
  const hour24 = selectedDate?.getHours() ?? 9;
  const hour12 = hour24 % 12 || 12;
  const hourValue = String(hour12).padStart(2, "0");
  const minuteValue = String(selectedDate?.getMinutes() ?? 0).padStart(2, "0");
  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const minutes = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0"));

  const updateTime = (hour: string, minute: string, period: string) => {
    if (!selectedDate) return;
    let hours = Number(hour) % 12;
    if (period === "PM") hours += 12;
    const next = new Date(selectedDate);
    next.setHours(hours, Number(minute), 0, 0);
    onChange(toLocalInputValue(next));
  };

  const selectDate = (date?: Date) => {
    if (!date) return;
    const next = new Date(date);
    next.setHours(hour24, selectedDate?.getMinutes() ?? 0, 0, 0);
    onChange(toLocalInputValue(next));
  };

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="min-w-48 justify-start gap-2"
            aria-label={selectedDate ? `Scheduled for ${formatDateTime(selectedDate)}` : "Choose a schedule date and time"}
          >
            <CalendarClock className="size-4 text-primary" />
            {selectedDate ? formatDateTime(selectedDate) : "Set date and time"}
          </Button>
        }
      />
      <PopoverContent align="end" className="w-auto p-3">
        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={selectDate}
          disabled={{ before: new Date(new Date().setHours(0, 0, 0, 0)) }}
          autoFocus
        />
        <div className="flex items-center gap-2 border-t border-border pt-3">
          <Clock3 className="size-4 shrink-0 text-muted-foreground" />
          <Select
            value={hourValue}
            onValueChange={(hour) => { if (hour) updateTime(hour, minuteValue, meridiem); }}
            disabled={!selectedDate || disabled}
          >
            <SelectTrigger aria-label="Hour" className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-52">
              {Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0")).map((hour) => (
                <SelectItem key={hour} value={hour}>{hour}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span aria-hidden className="text-muted-foreground">:</span>
          <Select
            value={minuteValue}
            onValueChange={(minute) => { if (minute) updateTime(hourValue, minute, meridiem); }}
            disabled={!selectedDate || disabled}
          >
            <SelectTrigger aria-label="Minute" className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-52">
              {minutes.map((minute) => <SelectItem key={minute} value={minute}>{minute}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select
            value={meridiem}
            onValueChange={(period) => { if (period) updateTime(hourValue, minuteValue, period); }}
            disabled={!selectedDate || disabled}
          >
            <SelectTrigger aria-label="AM or PM" className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="AM">AM</SelectItem>
              <SelectItem value="PM">PM</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {!selectedDate ? <p className="pt-1 text-xs text-muted-foreground">Choose a day to set a time.</p> : null}
      </PopoverContent>
    </Popover>
  );
}
