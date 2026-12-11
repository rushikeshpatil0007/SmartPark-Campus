import io
import csv
from datetime import datetime
from typing import List, Dict, Any, Optional

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from reportlab.lib.pagesizes import letter, landscape
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    """Adds 'Page X of Y' and document footer to all generated PDF pages."""
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_number(num_pages)
            super().showPage()
        super().save()

    def draw_page_number(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#64748B"))
        # Footer text
        footer_text = f"Page {self._pageNumber} of {page_count}  |  CampusPark AI - Smart Parking Management"
        self.drawRightString(self._pagesize[0] - 30, 18, footer_text)
        self.drawString(30, 18, "CONFIDENTIAL & PROPRIETARY  |  Official Campus Administrative Record")
        self.restoreState()


class ExportService:
    """
    Standardized multi-format export generator for Campus Smart Parking reports.
    Supports CSV, Excel (.xlsx), and PDF with custom headers, active filter tags,
    totals summary rows, and pagination metadata.
    """

    @staticmethod
    def export_csv(
        title: str,
        headers: List[str],
        rows: List[List[Any]],
        filters_str: str = "",
        totals_row: Optional[List[Any]] = None
    ) -> io.StringIO:
        output = io.StringIO()
        writer = csv.writer(output)
        
        # Meta commentary
        writer.writerow([f"# REPORT: {title}"])
        writer.writerow([f"# Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')}"])
        if filters_str:
            writer.writerow([f"# Active Filters: {filters_str}"])
        writer.writerow([])
        
        # Table data
        writer.writerow(headers)
        for row in rows:
            writer.writerow([str(item) if item is not None else "" for item in row])

        if totals_row:
            writer.writerow([])
            writer.writerow(totals_row)

        output.seek(0)
        return output

    @staticmethod
    def export_excel(
        title: str,
        headers: List[str],
        rows: List[List[Any]],
        filters_str: str = "",
        totals_row: Optional[List[Any]] = None
    ) -> io.BytesIO:
        wb = Workbook()
        ws = wb.active
        ws.title = title[:30]

        num_cols = len(headers)

        # 1. Title Banner
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=num_cols)
        title_cell = ws.cell(row=1, column=1)
        title_cell.value = f"CAMPUS SMART PARKING SYSTEM - {title.upper()}"
        title_cell.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
        title_cell.fill = PatternFill(start_color="1C2541", end_color="1C2541", fill_type="solid")
        title_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[1].height = 36

        # 2. Metadata & Filters
        gen_time = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')
        filter_display = f" | Filters: {filters_str}" if filters_str else ""
        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=num_cols)
        meta_cell = ws.cell(row=2, column=1)
        meta_cell.value = f"Generated: {gen_time} | Total Records: {len(rows)}{filter_display}"
        meta_cell.font = Font(name="Calibri", size=9, italic=True, color="06B6D4")
        meta_cell.fill = PatternFill(start_color="0B132B", end_color="0B132B", fill_type="solid")
        meta_cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.row_dimensions[2].height = 20

        # 3. Table Column Headers
        header_fill = PatternFill(start_color="3A506B", end_color="3A506B", fill_type="solid")
        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        thin_border = Border(
            left=Side(style='thin', color='CCCCCC'),
            right=Side(style='thin', color='CCCCCC'),
            top=Side(style='thin', color='CCCCCC'),
            bottom=Side(style='thin', color='CCCCCC')
        )

        for col_idx, header in enumerate(headers, 1):
            cell = ws.cell(row=3, column=col_idx, value=header)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = Alignment(horizontal="center", vertical="center")
            cell.border = thin_border
        ws.row_dimensions[3].height = 26

        # 4. Data Rows
        zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
        last_row_idx = 3

        for row_idx, row_data in enumerate(rows, 4):
            last_row_idx = row_idx
            fill = zebra_fill if row_idx % 2 == 0 else PatternFill(fill_type=None)
            for col_idx, val in enumerate(row_data, 1):
                val_str = str(val) if val is not None else ""
                cell = ws.cell(row=row_idx, column=col_idx, value=val_str)
                cell.font = Font(name="Calibri", size=10)
                cell.fill = fill
                cell.border = thin_border
                cell.alignment = Alignment(vertical="center")

        # 5. Totals Row
        if totals_row:
            tot_row_idx = last_row_idx + 1
            tot_fill = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
            tot_font = Font(name="Calibri", size=10, bold=True, color="0F172A")
            for col_idx, val in enumerate(totals_row, 1):
                val_str = str(val) if val is not None else ""
                cell = ws.cell(row=tot_row_idx, column=col_idx, value=val_str)
                cell.font = tot_font
                cell.fill = tot_fill
                cell.border = thin_border
                cell.alignment = Alignment(vertical="center", horizontal="center" if col_idx == 1 else "left")
            ws.row_dimensions[tot_row_idx].height = 24

        from openpyxl.utils import get_column_letter

        # Auto fit column widths
        for col_idx in range(1, num_cols + 1):
            col_letter = get_column_letter(col_idx)
            max_len = max(len(str(ws.cell(row=r, column=col_idx).value or '')) for r in range(3, last_row_idx + 2))
            ws.column_dimensions[col_letter].width = max(max_len + 4, 13)

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        return output

    @staticmethod
    def export_pdf(
        title: str,
        headers: List[str],
        rows: List[List[Any]],
        filters_str: str = "",
        totals_row: Optional[List[Any]] = None
    ) -> io.BytesIO:
        output = io.BytesIO()
        doc = SimpleDocTemplate(
            output,
            pagesize=landscape(letter),
            rightMargin=25,
            leftMargin=25,
            topMargin=25,
            bottomMargin=35
        )

        elements = []
        styles = getSampleStyleSheet()

        title_style = ParagraphStyle(
            'ReportTitle',
            parent=styles['Heading1'],
            fontName='Helvetica-Bold',
            fontSize=15,
            textColor=colors.HexColor('#1C2541'),
            spaceAfter=4,
            alignment=1
        )
        subtitle_style = ParagraphStyle(
            'ReportSubtitle',
            parent=styles['Normal'],
            fontName='Helvetica',
            fontSize=9,
            textColor=colors.HexColor('#0284C7'),
            spaceAfter=12,
            alignment=1
        )

        gen_time = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')
        elements.append(Paragraph(f"CampusPark AI — {title}", title_style))
        filter_text = f" | Filters: {filters_str}" if filters_str else ""
        elements.append(Paragraph(f"Official Campus Report | Generated: {gen_time} | Total Records: {len(rows)}{filter_text}", subtitle_style))

        # Build table data
        table_data = [headers]
        for row in rows[:150]:  # Up to 150 records for optimal PDF render speed
            formatted_row = [str(item) if item is not None else "-" for item in row]
            table_data.append(formatted_row)

        if totals_row:
            table_data.append([str(t) if t is not None else "" for t in totals_row])

        # Style Table
        table_style_commands = [
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1C2541')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 8),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 5),
            ('TOPPADDING', (0, 0), (-1, 0), 5),
            ('BACKGROUND', (0, 1), (-1, -1), colors.HexColor('#F8FAFC')),
            ('ROWBACKGROUNDS', (0, 1), (-1, -2 if totals_row else -1), [colors.white, colors.HexColor('#F1F5F9')]),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#CBD5E1')),
            ('FONTNAME', (0, 1), (-1, -1), 'Helvetica'),
            ('FONTSIZE', (0, 1), (-1, -1), 7.5),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ]

        if totals_row:
            table_style_commands.extend([
                ('BACKGROUND', (0, -1), (-1, -1), colors.HexColor('#E2E8F0')),
                ('FONTNAME', (0, -1), (-1, -1), 'Helvetica-Bold'),
                ('FONTSIZE', (0, -1), (-1, -1), 8),
                ('TEXTCOLOR', (0, -1), (-1, -1), colors.HexColor('#0F172A')),
            ])

        table = Table(table_data, repeatRows=1)
        table.setStyle(TableStyle(table_style_commands))

        elements.append(table)
        doc.build(elements, canvasmaker=NumberedCanvas)
        output.seek(0)
        return output
