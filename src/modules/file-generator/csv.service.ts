import { Injectable, NotFoundException } from "@nestjs/common";
import { parse } from "json2csv";
import { PrismaService } from "nestjs-prisma";
import * as xlsx from "xlsx";

@Injectable()
export class CsvService {
  constructor(private readonly prisma: PrismaService) {}

  async generateFile(
    data: any[],
    fields: string[],
    fieldNames: string[],
    fileType: "EXCEL" | "CSV"
  ): Promise<Buffer | string> {
    const mappedData = data.map((item) => {
      const mappedItem: any = {};
  
      fields.forEach((field, index) => {
        let value = item[field];
  
        // ⚡ Check if field is 'check_in_time' or 'check_out_time'
        if (field === 'check_in_time' || field === 'check_out_time') {
          if (value) {
            const utcDate = new Date(value);
            // Add 6 hours
            const localDate = new Date(utcDate.getTime() + 6 * 60 * 60 * 1000);
            value = localDate.toISOString().replace("T", " ").substring(0, 19); // format YYYY-MM-DD HH:mm:ss
          }
        }
  
        if (value && typeof value === "object") {
          mappedItem[fieldNames[index]] = JSON.stringify(value);
        } else {
          mappedItem[fieldNames[index]] = value;
        }
      });
  
      return mappedItem;
    });
  
    if (fileType === "EXCEL") {
      const headerRow = fieldNames;
      const dataRows = mappedData.map((item) =>
        fieldNames.map((fieldName) => item[fieldName])
      );
  
      const parsedData = [headerRow, ...dataRows];
  
      const ws = xlsx.utils.aoa_to_sheet(parsedData);
      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, ws, "Sheet1");
      return xlsx.write(wb, { bookType: "xlsx", type: "buffer" });
    } else if (fileType === "CSV") {
      return parse(mappedData, {
        fields: fieldNames
      });
    } else {
      throw new Error("INVALID_FILE_TYPE");
    }
  }

}
