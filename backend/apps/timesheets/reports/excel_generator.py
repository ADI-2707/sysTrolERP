import datetime
import io
from decimal import Decimal

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


def _decimal_hours_to_time(hours: Decimal) -> datetime.time:
    total_minutes = int(round(float(hours) * 60))
    total_minutes = max(0, min(total_minutes, 23 * 60 + 59))
    return datetime.time(total_minutes // 60, total_minutes % 60)


def _apply_border_to_range(ws, min_col: int, min_row: int, max_col: int, max_row: int, border):
    for r in range(min_row, max_row + 1):
        for c in range(min_col, max_col + 1):
            ws.cell(row=r, column=c).border = border


def _build_sts_week_sheet(ws, week_data: dict, meta: dict) -> None:
    ws.views.sheetView[0].showGridLines = True

    font_banner = Font(name="Arial", size=16, bold=True, color="0F172A")
    font_title = Font(name="Arial", size=13, bold=True, color="0F172A")
    font_bold = Font(name="Arial", size=10, bold=True, color="0F172A")
    font_meta_small = Font(name="Arial", size=9, bold=True, color="0F172A")
    font_regular = Font(name="Arial", size=10, color="0F172A")

    fill_banner = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    fill_header = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
    fill_input = PatternFill(start_color="FFFFCC", end_color="FFFFCC", fill_type="solid")
    fill_totals = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")

    thin_side = Side(border_style="thin", color="000000")
    thin_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    align_left_center = Alignment(horizontal="left", vertical="center", wrap_text=True)
    align_left_top = Alignment(horizontal="left", vertical="top", wrap_text=True)

    ws.merge_cells("A1:I1")
    ws["A1"] = meta["client_name"]
    ws["A1"].font = font_banner
    ws["A1"].fill = fill_banner
    ws["A1"].alignment = align_center
    ws.row_dimensions[1].height = 34

    ws.merge_cells("A2:I2")
    ws["A2"] = "SITE TIME SHEET (STS)"
    ws["A2"].font = font_title
    ws["A2"].alignment = align_center
    ws.row_dimensions[2].height = 26

    ws.row_dimensions[3].height = 22
    ws.row_dimensions[4].height = 22
    ws.row_dimensions[5].height = 22
    ws.row_dimensions[6].height = 22
    ws.row_dimensions[7].height = 26
    ws.row_dimensions[8].height = 22

    ws.merge_cells("A3:A5")
    ws["A3"] = "Customer Name"
    ws["A3"].font = font_bold
    ws["A3"].alignment = align_left_center

    ws.merge_cells("B3:D5")
    ws["B3"] = meta["client_name"]
    ws["B3"].font = font_bold
    ws["B3"].fill = fill_input
    ws["B3"].alignment = align_center

    ws.merge_cells("E3:F3")
    ws["E3"] = "Project Name"
    ws["E3"].font = font_bold
    ws["E3"].alignment = align_center

    ws.merge_cells("E4:F5")
    ws["E4"] = meta["project_label"]
    ws["E4"].font = font_bold
    ws["E4"].fill = fill_input
    ws["E4"].alignment = align_center

    ws.merge_cells("G3:G4")
    ws["G3"] = "Engineer's Name"
    ws["G3"].font = font_bold
    ws["G3"].alignment = align_center

    ws.merge_cells("H3:H4")
    ws["H3"] = meta["engineer_name"]
    ws["H3"].font = font_bold
    ws["H3"].fill = fill_input
    ws["H3"].alignment = align_center

    ws["I3"] = "Week No."
    ws["I3"].font = font_bold
    ws["I3"].alignment = align_center

    ws["I4"] = week_data["iso_week_no"]
    ws["I4"].font = font_bold
    ws["I4"].alignment = align_center

    ws["G5"] = "Employee No."
    ws["G5"].font = font_bold
    ws["G5"].alignment = align_center

    ws["H5"] = meta["employee_code"]
    ws["H5"].font = font_bold
    ws["H5"].fill = fill_input
    ws["H5"].alignment = align_center

    ws["I5"] = "Week Start Date"
    ws["I5"].font = font_bold
    ws["I5"].alignment = align_center

    ws["I6"] = week_data["week_start_date"]
    ws["I6"].font = font_bold
    ws["I6"].fill = fill_input
    ws["I6"].number_format = "d-mmm-yyyy"
    ws["I6"].alignment = align_center

    ws.merge_cells("A6:A8")
    ws["A6"] = "Site Location"
    ws["A6"].font = font_bold
    ws["A6"].alignment = align_left_center

    ws.merge_cells("B6:D8")
    ws["B6"] = meta["site_location"]
    ws["B6"].font = font_bold
    ws["B6"].fill = fill_input
    ws["B6"].alignment = align_center

    ws.merge_cells("E6:F6")
    ws["E6"] = "Site Reporting Date"
    ws["E6"].font = font_bold
    ws["E6"].alignment = align_center

    ws.merge_cells("E7:F8")
    ws["E7"] = meta["reporting_date"]
    ws["E7"].font = font_bold
    ws["E7"].fill = fill_input
    ws["E7"].number_format = "d-mmm-yyyy"
    ws["E7"].alignment = align_center

    ws.merge_cells("G6:G8")
    ws["G6"] = "Site Leaving Date"
    ws["G6"].font = font_bold
    ws["G6"].alignment = align_center

    ws.merge_cells("H6:H8")
    ws["H6"] = meta["leaving_date"]
    ws["H6"].font = font_bold
    ws["H6"].fill = fill_input
    ws["H6"].number_format = "d-mmm-yyyy"
    ws["H6"].alignment = align_center

    ws["I7"] = "Working Hours Per Day (including Lunch break)"
    ws["I7"].font = font_meta_small
    ws["I7"].alignment = align_center

    wh_val = meta["working_hours_per_day"]
    ws["I8"] = int(wh_val) if wh_val == wh_val.to_integral_value() else float(wh_val)
    ws["I8"].font = font_bold
    ws["I8"].fill = fill_input
    ws["I8"].number_format = "0.##"
    ws["I8"].alignment = align_center

    ws.row_dimensions[9].height = 20
    ws.row_dimensions[10].height = 20

    ws.merge_cells("A9:A10")
    ws["A9"] = "Date"
    ws["A9"].font = font_bold
    ws["A9"].fill = fill_header
    ws["A9"].alignment = align_center

    ws.merge_cells("B9:E9")
    ws["B9"] = "Working Hours"
    ws["B9"].font = font_bold
    ws["B9"].fill = fill_header
    ws["B9"].alignment = align_center

    for col_idx, sub_hdr in [(2, "Normal"), (3, "Total"), (4, "From"), (5, "To")]:
        c = ws.cell(row=10, column=col_idx, value=sub_hdr)
        c.font = font_bold
        c.fill = fill_header
        c.alignment = align_center

    ws.merge_cells("F9:I10")
    ws["F9"] = "Work description"
    ws["F9"].font = font_bold
    ws["F9"].fill = fill_header
    ws["F9"].alignment = align_center

    normal_time_val = _decimal_hours_to_time(wh_val)
    first_data_row = 11
    for idx, day_item in enumerate(week_data["days"]):
        r = first_data_row + idx
        ws.row_dimensions[r].height = 34

        c_date = ws.cell(
            row=r,
            column=1,
            value="=I6" if idx == 0 else f"=A{r - 1}+1",
        )
        c_date.font = font_regular
        c_date.number_format = "dddd, mmmm dd, yyyy"
        c_date.alignment = align_left_center

        c_norm = ws.cell(row=r, column=2)
        c_tot = ws.cell(row=r, column=3)
        c_from = ws.cell(row=r, column=4)
        c_to = ws.cell(row=r, column=5)

        if day_item["is_worked"]:
            c_norm.value = normal_time_val
            c_tot.value = f"=MOD(E{r}-D{r},1)"
            c_from.value = day_item["start_time"]
            c_to.value = day_item["end_time"]
            desc_val = day_item["note"] or "-"
        else:
            c_norm.value = None
            c_tot.value = None
            c_from.value = "-"
            c_to.value = "-"
            desc_val = "N/A"

        for cell_item in (c_norm, c_tot, c_from, c_to):
            cell_item.font = font_regular
            cell_item.number_format = "h:mm"
            cell_item.alignment = align_center

        c_from.fill = fill_input
        c_to.fill = fill_input

        ws.merge_cells(start_row=r, start_column=6, end_row=r, end_column=9)
        c_desc = ws.cell(row=r, column=6, value=desc_val)
        c_desc.font = font_regular
        c_desc.fill = fill_input
        c_desc.alignment = align_left_top

    last_data_row = first_data_row + len(week_data["days"]) - 1
    total_row = last_data_row + 1
    mandays_row = total_row + 1
    comments_row = mandays_row + 1
    sign_hdr_row = comments_row + 1
    sign_name_row = sign_hdr_row + 1
    sign_box_row = sign_name_row + 1

    ws.row_dimensions[total_row].height = 22
    ws["A" + str(total_row)] = "Total"
    ws["A" + str(total_row)].font = font_bold
    ws["A" + str(total_row)].fill = fill_totals
    ws["A" + str(total_row)].alignment = align_left_center

    c_tot_norm = ws.cell(
        row=total_row,
        column=2,
        value=f"=SUM(B{first_data_row}:B{last_data_row})*24",
    )
    c_tot_norm.font = font_bold
    c_tot_norm.fill = fill_totals
    c_tot_norm.number_format = "0.00"
    c_tot_norm.alignment = align_center

    c_tot_all = ws.cell(
        row=total_row,
        column=3,
        value=f"=SUM(C{first_data_row}:C{last_data_row})*24",
    )
    c_tot_all.font = font_bold
    c_tot_all.fill = fill_totals
    c_tot_all.number_format = "0.00"
    c_tot_all.alignment = align_center

    ws.merge_cells(start_row=total_row, start_column=4, end_row=total_row, end_column=9)

    ws.row_dimensions[mandays_row].height = 22
    ws["A" + str(mandays_row)] = "Total Man Days"
    ws["A" + str(mandays_row)].font = font_bold
    ws["A" + str(mandays_row)].fill = fill_totals
    ws["A" + str(mandays_row)].alignment = align_left_center

    c_md_norm = ws.cell(
        row=mandays_row,
        column=2,
        value=f"=B{total_row}/$I$8",
    )
    c_md_norm.font = font_bold
    c_md_norm.fill = fill_totals
    c_md_norm.number_format = "0.00"
    c_md_norm.alignment = align_center

    c_md_all = ws.cell(
        row=mandays_row,
        column=3,
        value=f"=C{total_row}/$I$8",
    )
    c_md_all.font = font_bold
    c_md_all.fill = fill_totals
    c_md_all.number_format = "0.00"
    c_md_all.alignment = align_center

    ws.merge_cells(start_row=mandays_row, start_column=4, end_row=mandays_row, end_column=9)

    ws.row_dimensions[comments_row].height = 56
    ws.merge_cells(start_row=comments_row, start_column=1, end_row=comments_row, end_column=9)
    c_comm = ws.cell(row=comments_row, column=1, value="Customer Comments, if any :")
    c_comm.font = font_bold
    c_comm.fill = fill_input
    c_comm.alignment = align_left_top

    ws.row_dimensions[sign_hdr_row].height = 24
    ws.row_dimensions[sign_name_row].height = 24
    ws.row_dimensions[sign_box_row].height = 40

    ws.merge_cells(start_row=sign_hdr_row, start_column=1, end_row=sign_hdr_row, end_column=4)
    ws.cell(row=sign_hdr_row, column=1, value="Engineer").font = font_bold
    ws.cell(row=sign_hdr_row, column=1).alignment = align_center

    ws.merge_cells(start_row=sign_hdr_row, start_column=5, end_row=sign_hdr_row, end_column=7)
    ws.cell(row=sign_hdr_row, column=5, value="Commissioning / Site Manager").font = font_bold
    ws.cell(row=sign_hdr_row, column=5).alignment = align_center

    ws.merge_cells(start_row=sign_hdr_row, start_column=8, end_row=sign_hdr_row, end_column=9)
    ws.cell(row=sign_hdr_row, column=8, value="Customer Representative").font = font_bold
    ws.cell(row=sign_hdr_row, column=8).alignment = align_center

    ws.merge_cells(start_row=sign_name_row, start_column=1, end_row=sign_name_row, end_column=4)
    c_eng_sign = ws.cell(row=sign_name_row, column=1, value="=H3")
    c_eng_sign.font = font_regular
    c_eng_sign.alignment = align_center

    ws.merge_cells(start_row=sign_name_row, start_column=5, end_row=sign_name_row, end_column=7)
    ws.merge_cells(start_row=sign_name_row, start_column=8, end_row=sign_name_row, end_column=9)
    ws.cell(row=sign_name_row, column=8).fill = fill_input

    ws.merge_cells(start_row=sign_box_row, start_column=1, end_row=sign_box_row, end_column=4)
    ws.merge_cells(start_row=sign_box_row, start_column=5, end_row=sign_box_row, end_column=7)
    ws.merge_cells(start_row=sign_box_row, start_column=8, end_row=sign_box_row, end_column=9)

    _apply_border_to_range(ws, 1, 1, 9, sign_box_row, thin_border)

    col_widths = {
        1: 28,
        2: 10,
        3: 10,
        4: 9,
        5: 9,
        6: 16,
        7: 18,
        8: 22,
        9: 24,
    }
    for col_idx, width in col_widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width

    ws.page_setup.orientation = ws.ORIENTATION_PORTRAIT
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1
    ws.print_area = f"$A$1:$I${sign_box_row}"


def _convert_legacy_to_weeks_data(
    *,
    timesheet=None,
    project=None,
    rows=None,
    week_days=None,
    policy=None,
    range_data=None,
) -> dict:
    if range_data:
        employee = range_data["employee"]
        project = range_data["project"]
        policy = range_data["policy"]
        reporting_date = range_data["start_date"]
        leaving_date = range_data["end_date"]
        day_lookup = {d["date"]: d for d in range_data["days"]}
    else:
        employee = timesheet.employee
        reporting_date = week_days[0] if week_days else timesheet.week_start_date
        leaving_date = week_days[-1] if week_days else (reporting_date + datetime.timedelta(days=6))
        project_rows = [r for r in (rows or []) if r.project_id == project.id]
        day_lookup = {}
        for d in week_days or []:
            day_entries = [e for r in project_rows for e in r.entries.all() if e.date == d]
            hours = sum((e.hours for e in day_entries), Decimal("0.00"))
            worked = [
                e for e in day_entries if e.hours > Decimal("0.00") and e.start_time and e.end_time
            ]
            st = min(e.start_time for e in worked) if worked else None
            et = max(e.end_time for e in worked) if worked else None
            note = " | ".join(e.note.strip() for e in day_entries if e.note and e.note.strip())
            day_lookup[d] = {
                "date": d,
                "hours": hours,
                "start_time": st,
                "end_time": et,
                "note": note,
            }

    working_hours_per_day = (
        policy.daily_regular_hours + policy.break_duration_hours if policy else Decimal("9.00")
    )
    if working_hours_per_day <= Decimal("0.00"):
        working_hours_per_day = Decimal("9.00")

    first_monday = reporting_date - datetime.timedelta(days=reporting_date.weekday())
    last_monday = leaving_date - datetime.timedelta(days=leaving_date.weekday())

    weeks = []
    week_idx = 1
    cur_monday = first_monday
    while cur_monday <= last_monday:
        days = []
        for i in range(7):
            d = cur_monday + datetime.timedelta(days=i)
            item = day_lookup.get(d)
            hours = item["hours"] if item else Decimal("0.00")
            st = item.get("start_time") if item else None
            et = item.get("end_time") if item else None
            if isinstance(st, str) and ":" in st:
                sh, sm = map(int, st.split(":")[:2])
                st = datetime.time(sh, sm)
            if isinstance(et, str) and ":" in et:
                eh, em = map(int, et.split(":")[:2])
                et = datetime.time(eh, em)
            days.append(
                {
                    "date": d,
                    "hours": hours,
                    "start_time": st,
                    "end_time": et,
                    "note": item.get("note", "") if item else "",
                    "is_worked": hours > Decimal("0.00") and st is not None and et is not None,
                }
            )
        weeks.append(
            {
                "week_index": week_idx,
                "sheet_name": f"Wk_{week_idx}",
                "iso_week_no": cur_monday.isocalendar().week,
                "week_start_date": cur_monday,
                "days": days,
            }
        )
        week_idx += 1
        cur_monday += datetime.timedelta(days=7)

    return {
        "employee": employee,
        "project": project,
        "policy": policy,
        "reporting_date": reporting_date,
        "leaving_date": leaving_date,
        "working_hours_per_day": working_hours_per_day,
        "weeks": weeks,
    }


def generate_site_diary_excel(
    *,
    weeks_data: dict | None = None,
    timesheet=None,
    project=None,
    rows=None,
    week_days=None,
    policy=None,
    range_data=None,
) -> bytes:
    if weeks_data is None:
        weeks_data = _convert_legacy_to_weeks_data(
            timesheet=timesheet,
            project=project,
            rows=rows,
            week_days=week_days,
            policy=policy,
            range_data=range_data,
        )

    proj = weeks_data["project"]
    emp = weeks_data["employee"]
    client_name = (proj.client_name or "").strip() or proj.name
    location_parts = [
        p.strip() for p in [proj.site_city_or_plant, proj.site_country] if p and p.strip()
    ]
    site_location = ", ".join(location_parts) if location_parts else "-"

    meta = {
        "client_name": client_name,
        "project_label": f"{proj.name} ({proj.code})",
        "site_location": site_location,
        "engineer_name": emp.full_name,
        "employee_code": emp.employee_code,
        "reporting_date": weeks_data["reporting_date"],
        "leaving_date": weeks_data["leaving_date"],
        "working_hours_per_day": weeks_data["working_hours_per_day"],
    }

    wb = openpyxl.Workbook()
    weeks = weeks_data["weeks"]
    for idx, week_item in enumerate(weeks):
        if idx == 0:
            ws = wb.active
            ws.title = week_item["sheet_name"]
        else:
            ws = wb.create_sheet(title=week_item["sheet_name"])
        _build_sts_week_sheet(ws, week_item, meta)

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
