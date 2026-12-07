import datetime
from decimal import Decimal

from django.db.models import Q
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.accounts.models import User
from apps.core.timezone import company_today, get_effective_today, week_bounds
from apps.projects.models import Project
from apps.timesheets.models import (
    Timesheet,
    TimesheetEntry,
    TimesheetPolicy,
    TimesheetWeekStatus,
)
from apps.timesheets.rules import can_edit_week, is_cell_editable


def parse_week_param(week_str: str | None) -> datetime.date:
    if not week_str:
        return company_today()
    try:
        return datetime.date.fromisoformat(week_str.strip())
    except (ValueError, AttributeError):
        raise ValidationError({"week": ["Invalid date format. Use YYYY-MM-DD."]})


def get_own_timesheet(
    user: User,
    week_str: str | None = None,
    client_tz: str | None = None,
) -> dict:
    if getattr(user, "role", None) == "SUPER":
        raise PermissionDenied("Super admin does not have a personal timesheet.")

    target_date = parse_week_param(week_str)
    monday, sunday = week_bounds(target_date)
    today = get_effective_today(client_tz)
    current_monday, _ = week_bounds(today)
    if monday > current_monday:
        raise ValidationError({"week": ["Cannot navigate to a future week."]})

    timesheet, _ = Timesheet.objects.get_or_create(
        employee=user,
        week_start_date=monday,
    )

    policy = TimesheetPolicy.get_current()

    active_projects = list(
        Project.objects.filter(is_active=True, created_at__date__lte=sunday).order_by("code")
    )
    assigned_projects = active_projects
    assigned_project_ids = {p.id for p in assigned_projects}

    rows = list(
        timesheet.rows.select_related("project").prefetch_related("entries").order_by("created_at")
    )

    week_days = [monday + datetime.timedelta(days=i) for i in range(7)]

    day_totals = {}
    day_regular = {}
    day_overtime = {}

    for d in week_days:
        day_entries = [e for r in rows for e in r.entries.all() if e.date == d]
        day_total = sum((e.hours for e in day_entries), Decimal("0.00"))
        if d.weekday() == 6:
            regular = Decimal("0.00")
            overtime = day_total
        else:
            regular = min(day_total, policy.daily_regular_hours)
            overtime = max(Decimal("0.00"), day_total - policy.daily_regular_hours)

        d_str = d.isoformat()
        day_totals[d_str] = str(day_total)
        day_regular[d_str] = str(regular)
        day_overtime[d_str] = str(overtime)

    total_week_hours = sum((Decimal(v) for v in day_totals.values()), Decimal("0.00"))
    total_regular_hours = sum((Decimal(v) for v in day_regular.values()), Decimal("0.00"))
    total_overtime_hours = sum((Decimal(v) for v in day_overtime.values()), Decimal("0.00"))

    rows_data = []
    for r in rows:
        row_entries = []
        row_total = Decimal("0.00")
        is_assigned = r.project_id in assigned_project_ids

        for d in week_days:
            entry = next((e for e in r.entries.all() if e.date == d), None)
            hours_dec = entry.hours if entry else Decimal("0.00")
            row_total += hours_dec

            project_tz = getattr(r.project, "site_timezone", None)
            cell_effective_today = get_effective_today(client_tz, project_tz)
            project_created_date = r.project.created_at.date() if r.project.created_at else None
            editable = is_cell_editable(
                cell_date=d,
                week_start_date=monday,
                week_status=timesheet.status,
                project_is_active=r.project.is_active,
                is_assigned=is_assigned,
                today=cell_effective_today,
                project_created_date=project_created_date,
            )

            row_entries.append(
                {
                    "entry_id": entry.id if entry else None,
                    "date": d.isoformat(),
                    "hours": str(hours_dec),
                    "note": entry.note if entry else "",
                    "start_time": entry.start_time.strftime("%H:%M")
                    if entry and entry.start_time
                    else None,
                    "end_time": entry.end_time.strftime("%H:%M")
                    if entry and entry.end_time
                    else None,
                    "is_editable": editable,
                }
            )

        rows_data.append(
            {
                "id": r.id,
                "project": {
                    "id": r.project.id,
                    "code": r.project.code,
                    "name": r.project.name,
                    "slug": r.project.slug,
                    "client_name": r.project.client_name,
                    "site_city_or_plant": r.project.site_city_or_plant,
                    "site_country": r.project.site_country,
                    "is_active": r.project.is_active,
                    "created_at": r.project.created_at.date().isoformat()
                    if r.project.created_at
                    else None,
                },
                "description": r.description,
                "row_total": str(row_total),
                "entries": row_entries,
            }
        )

    return {
        "id": timesheet.id,
        "week_start_date": monday.isoformat(),
        "week_end_date": sunday.isoformat(),
        "status": timesheet.status,
        "can_edit": can_edit_week(week_start_date=monday, status=timesheet.status, today=today),
        "can_submit": timesheet.status in ("OPEN", "RETURNED"),
        "return_reason": timesheet.return_reason,
        "submitted_at": timesheet.submitted_at.isoformat() if timesheet.submitted_at else None,
        "approved_at": timesheet.approved_at.isoformat() if timesheet.approved_at else None,
        "approved_by_label": timesheet.approved_by_label,
        "returned_at": timesheet.returned_at.isoformat() if timesheet.returned_at else None,
        "returned_by_label": timesheet.returned_by_label,
        "policy": {
            "daily_regular_hours": str(policy.daily_regular_hours),
            "hour_step": str(policy.hour_step),
            "break_duration_hours": str(policy.break_duration_hours),
            "overtime_threshold_daily": str(policy.overtime_threshold_daily),
        },
        "days": [d.isoformat() for d in week_days],
        "day_totals": day_totals,
        "day_regular": day_regular,
        "day_overtime": day_overtime,
        "total_week_hours": str(total_week_hours),
        "total_regular_hours": str(total_regular_hours),
        "total_overtime_hours": str(total_overtime_hours),
        "rows": rows_data,
        "assigned_projects": [
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "slug": p.slug,
            }
            for p in assigned_projects
        ],
        "available_projects": [
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "slug": p.slug,
                "client_name": p.client_name,
                "site_city_or_plant": p.site_city_or_plant,
                "site_country": p.site_country,
                "is_active": p.is_active,
            }
            for p in active_projects
        ],
    }


def build_timesheet_detail_for_admin(
    timesheet: Timesheet,
    current_user: User,
) -> dict:
    today = company_today()
    monday = timesheet.week_start_date
    sunday = monday + datetime.timedelta(days=6)
    policy = TimesheetPolicy.get_current()

    assigned_projects = list(
        Project.objects.filter(is_active=True, assignments__employee=timesheet.employee).order_by(
            "code"
        )
    )
    assigned_project_ids = {p.id for p in assigned_projects}

    rows = list(
        timesheet.rows.select_related("project").prefetch_related("entries").order_by("created_at")
    )

    week_days = [monday + datetime.timedelta(days=i) for i in range(7)]

    day_totals = {}
    day_regular = {}
    day_overtime = {}

    for d in week_days:
        day_entries = [e for r in rows for e in r.entries.all() if e.date == d]
        day_total = sum((e.hours for e in day_entries), Decimal("0.00"))
        if d.weekday() == 6:
            regular = Decimal("0.00")
            overtime = day_total
        else:
            regular = min(day_total, policy.daily_regular_hours)
            overtime = max(Decimal("0.00"), day_total - policy.daily_regular_hours)

        d_str = d.isoformat()
        day_totals[d_str] = str(day_total)
        day_regular[d_str] = str(regular)
        day_overtime[d_str] = str(overtime)

    total_week_hours = sum((Decimal(v) for v in day_totals.values()), Decimal("0.00"))
    total_regular_hours = sum((Decimal(v) for v in day_regular.values()), Decimal("0.00"))
    total_overtime_hours = sum((Decimal(v) for v in day_overtime.values()), Decimal("0.00"))

    rows_data = []
    for r in rows:
        row_entries = []
        row_total = Decimal("0.00")
        is_assigned = r.project_id in assigned_project_ids

        for d in week_days:
            entry = next((e for e in r.entries.all() if e.date == d), None)
            hours_dec = entry.hours if entry else Decimal("0.00")
            row_total += hours_dec

            project_created_date = r.project.created_at.date() if r.project.created_at else None
            editable = is_cell_editable(
                cell_date=d,
                week_start_date=monday,
                week_status=timesheet.status,
                project_is_active=r.project.is_active,
                is_assigned=is_assigned,
                today=today,
                project_created_date=project_created_date,
            )

            row_entries.append(
                {
                    "entry_id": entry.id if entry else None,
                    "date": d.isoformat(),
                    "hours": str(hours_dec),
                    "note": entry.note if entry else "",
                    "start_time": entry.start_time.strftime("%H:%M")
                    if entry and entry.start_time
                    else None,
                    "end_time": entry.end_time.strftime("%H:%M")
                    if entry and entry.end_time
                    else None,
                    "is_editable": editable,
                }
            )

        rows_data.append(
            {
                "id": r.id,
                "project": {
                    "id": r.project.id,
                    "code": r.project.code,
                    "name": r.project.name,
                    "slug": r.project.slug,
                    "client_name": r.project.client_name,
                    "site_city_or_plant": r.project.site_city_or_plant,
                    "site_country": r.project.site_country,
                    "is_active": r.project.is_active,
                    "created_at": r.project.created_at.date().isoformat()
                    if r.project.created_at
                    else None,
                },
                "description": r.description,
                "row_total": str(row_total),
                "entries": row_entries,
            }
        )

    is_super = getattr(current_user, "role", None) == "SUPER"
    is_own = current_user.id == timesheet.employee_id
    can_authorize = timesheet.status == TimesheetWeekStatus.SUBMITTED and (is_super or not is_own)

    return {
        "id": timesheet.id,
        "employee": {
            "id": timesheet.employee.id,
            "code": timesheet.employee.employee_code,
            "name": timesheet.employee.full_name,
            "designation": timesheet.employee.designation,
            "department": timesheet.employee.department,
        },
        "week_start_date": monday.isoformat(),
        "week_end_date": sunday.isoformat(),
        "status": timesheet.status,
        "can_approve": can_authorize,
        "can_return": can_authorize,
        "can_override": is_super,
        "return_reason": timesheet.return_reason,
        "submitted_at": timesheet.submitted_at.isoformat() if timesheet.submitted_at else None,
        "approved_at": timesheet.approved_at.isoformat() if timesheet.approved_at else None,
        "approved_by_label": timesheet.approved_by_label,
        "returned_at": timesheet.returned_at.isoformat() if timesheet.returned_at else None,
        "returned_by_label": timesheet.returned_by_label,
        "days": [d.isoformat() for d in week_days],
        "day_totals": day_totals,
        "day_regular": day_regular,
        "day_overtime": day_overtime,
        "total_week_hours": str(total_week_hours),
        "total_regular_hours": str(total_regular_hours),
        "total_overtime_hours": str(total_overtime_hours),
        "rows": rows_data,
    }


def get_timesheet_for_admin(
    *,
    employee_param: str,
    week_param: str,
    current_user: User,
) -> dict:
    target_date = parse_week_param(week_param)
    monday, _ = week_bounds(target_date)

    stripped = employee_param.strip()
    user = User.objects.filter(employee_code=stripped).first()
    if not user and stripped.isdigit():
        user = User.objects.filter(pk=int(stripped)).first()

    if not user:
        raise NotFound("Employee not found.")

    if getattr(user, "role", None) == "SUPER":
        raise PermissionDenied("Super administrator does not have timesheets.")

    timesheet = Timesheet.objects.filter(
        employee=user,
        week_start_date=monday,
    ).first()

    if not timesheet:
        timesheet, _ = Timesheet.objects.get_or_create(
            employee=user,
            week_start_date=monday,
        )

    return build_timesheet_detail_for_admin(timesheet, current_user=current_user)


def list_timesheets_for_admin(
    *,
    employee_filter: str = "",
    week_filter: str = "",
    status_filter: str = "",
    department: str = "",
    project_id: int | str | None = None,
    all_pending: bool = False,
    search: str = "",
    current_user: User | None = None,
):
    qs = (
        Timesheet.objects.exclude(employee__role="SUPER")
        .select_related("employee")
        .prefetch_related("rows__entries")
        .order_by("-week_start_date", "employee__employee_code")
    )

    if all_pending:
        qs = qs.filter(status=TimesheetWeekStatus.SUBMITTED)
        if current_user is not None and getattr(current_user, "role", None) != "SUPER":
            qs = qs.exclude(employee=current_user)
    elif week_filter:
        target_date = parse_week_param(week_filter)
        monday, _ = week_bounds(target_date)
        qs = qs.filter(week_start_date=monday)

    if department:
        qs = qs.filter(employee__department__iexact=department.strip())

    if project_id:
        try:
            pid = int(project_id)
            qs = qs.filter(rows__project_id=pid).distinct()
        except (ValueError, TypeError):
            pass

    search_val = (search or employee_filter).strip()
    if search_val:
        if search_val.isdigit():
            qs = qs.filter(Q(employee_id=int(search_val)) | Q(employee__employee_code=search_val))
        else:
            qs = qs.filter(
                Q(employee__employee_code__icontains=search_val)
                | Q(employee__full_name__icontains=search_val)
            )

    if not all_pending and status_filter:
        status_val = status_filter.strip().upper()
        if status_val in TimesheetWeekStatus.values:
            qs = qs.filter(status=status_val)

    return qs


def get_timesheet_dashboard_summary(
    week_str: str | None = None,
    current_user: User | None = None,
) -> dict:
    target_date = parse_week_param(week_str)
    monday, sunday = week_bounds(target_date)

    policy = TimesheetPolicy.get_current()
    active_employees_count = User.objects.filter(is_active=True).exclude(role="SUPER").count()

    week_timesheets = list(
        Timesheet.objects.filter(week_start_date=monday)
        .exclude(employee__role="SUPER")
        .select_related("employee")
        .prefetch_related("rows__entries")
    )

    submitted_count = sum(1 for ts in week_timesheets if ts.status == TimesheetWeekStatus.SUBMITTED)
    approved_count = sum(1 for ts in week_timesheets if ts.status == TimesheetWeekStatus.APPROVED)
    open_count = sum(1 for ts in week_timesheets if ts.status == TimesheetWeekStatus.OPEN)
    returned_count = sum(1 for ts in week_timesheets if ts.status == TimesheetWeekStatus.RETURNED)

    pending_qs = Timesheet.objects.filter(status=TimesheetWeekStatus.SUBMITTED).exclude(
        employee__role="SUPER"
    )
    if current_user is not None and getattr(current_user, "role", None) != "SUPER":
        pending_qs = pending_qs.exclude(employee=current_user)
    all_pending_count = pending_qs.count()

    week_days = [monday + datetime.timedelta(days=i) for i in range(7)]

    total_hours = Decimal("0.00")
    total_regular = Decimal("0.00")
    total_overtime = Decimal("0.00")

    for ts in week_timesheets:
        for d in week_days:
            day_hours = sum(
                (e.hours for r in ts.rows.all() for e in r.entries.all() if e.date == d),
                Decimal("0.00"),
            )
            if d.weekday() == 6:
                reg = Decimal("0.00")
                ot = day_hours
            else:
                reg = min(day_hours, policy.daily_regular_hours)
                ot = max(Decimal("0.00"), day_hours - policy.daily_regular_hours)
            total_hours += day_hours
            total_regular += reg
            total_overtime += ot

    return {
        "week_start_date": monday.isoformat(),
        "week_end_date": sunday.isoformat(),
        "active_employees_count": active_employees_count,
        "pending_approval_count": all_pending_count,
        "week_submitted_count": submitted_count,
        "week_approved_count": approved_count,
        "week_open_count": open_count,
        "week_returned_count": returned_count,
        "total_hours": str(total_hours),
        "total_regular_hours": str(total_regular),
        "total_overtime_hours": str(total_overtime),
    }


def get_site_diary_range_data(
    *,
    employee_id: int,
    project_id: int,
    start_date: datetime.date,
    end_date: datetime.date,
) -> dict:
    today = company_today()
    if start_date > today:
        raise ValidationError({"date_range": ["Cannot export site diary for future dates."]})

    if end_date > today:
        end_date = today

    if start_date > end_date:
        raise ValidationError({"date_range": ["start_date must be before or equal to end_date."]})

    if (end_date - start_date).days > 366:
        raise ValidationError({"date_range": ["Date range cannot exceed 366 days."]})

    user = User.objects.filter(pk=employee_id).first()
    if not user:
        raise NotFound("Employee not found.")

    project = Project.objects.prefetch_related("steps").filter(pk=project_id).first()
    if not project:
        raise NotFound("Project not found.")

    policy = TimesheetPolicy.get_current()

    entries_qs = (
        TimesheetEntry.objects.filter(
            row__timesheet__employee_id=employee_id,
            row__project_id=project_id,
            date__gte=start_date,
            date__lte=end_date,
        )
        .select_related("row__timesheet")
        .order_by("date")
    )

    entries_by_date: dict[datetime.date, list[TimesheetEntry]] = {}
    for entry in entries_qs:
        entries_by_date.setdefault(entry.date, []).append(entry)

    total_days_count = (end_date - start_date).days + 1
    days_data = []

    total_hours = Decimal("0.00")
    total_regular = Decimal("0.00")
    total_overtime = Decimal("0.00")
    days_worked_count = 0
    rest_days_worked_count = 0

    for i in range(total_days_count):
        current_date = start_date + datetime.timedelta(days=i)
        day_entries = entries_by_date.get(current_date, [])

        day_hours = sum((e.hours for e in day_entries), Decimal("0.00"))
        day_notes = " | ".join(e.note.strip() for e in day_entries if e.note and e.note.strip())

        if current_date.weekday() == 6:
            reg = Decimal("0.00")
            ot = day_hours
            if day_hours > Decimal("0.00"):
                rest_days_worked_count += 1
        else:
            reg = min(day_hours, policy.daily_regular_hours)
            ot = max(Decimal("0.00"), day_hours - policy.daily_regular_hours)

        if day_hours > Decimal("0.00"):
            days_worked_count += 1

        total_hours += day_hours
        total_regular += reg
        total_overtime += ot

        timing_entries = [e for e in day_entries if e.start_time and e.end_time]
        st_val = timing_entries[0].start_time.strftime("%H:%M") if timing_entries else None
        et_val = timing_entries[0].end_time.strftime("%H:%M") if timing_entries else None

        days_data.append(
            {
                "date": current_date,
                "date_str": current_date.isoformat(),
                "day_name": current_date.strftime("%a"),
                "hours": day_hours,
                "regular_hours": reg,
                "overtime_hours": ot,
                "note": day_notes,
                "start_time": st_val,
                "end_time": et_val,
            }
        )

    statuses = set(entries_qs.values_list("row__timesheet__status", flat=True))
    if not statuses or any(s in ("OPEN", "RETURNED") for s in statuses):
        watermark_text = "DRAFT — WORK IN PROGRESS"
    elif any(s == "SUBMITTED" for s in statuses):
        watermark_text = "PENDING APPROVAL"
    else:
        watermark_text = "sysTrol"

    return {
        "employee": user,
        "project": project,
        "policy": policy,
        "start_date": start_date,
        "end_date": end_date,
        "total_days": total_days_count,
        "days_worked": days_worked_count,
        "rest_days_worked": rest_days_worked_count,
        "total_hours": total_hours,
        "total_regular_hours": total_regular,
        "total_overtime_hours": total_overtime,
        "days": days_data,
        "has_entries": len(entries_qs) > 0,
        "watermark_text": watermark_text,
    }


def get_site_diary_weeks_data(
    *,
    employee_id: int,
    project_id: int,
    reporting_date: datetime.date,
    leaving_date: datetime.date,
) -> dict:
    today = company_today()
    if reporting_date > today:
        raise ValidationError({"date_range": ["Cannot export site diary for future dates."]})

    if reporting_date > leaving_date:
        raise ValidationError(
            {"date_range": ["Site reporting date must be before or equal to site leaving date."]}
        )

    if (leaving_date - reporting_date).days > 366:
        raise ValidationError({"date_range": ["Date range cannot exceed 366 days."]})

    user = User.objects.filter(pk=employee_id).first()
    if not user:
        raise NotFound("Employee not found.")

    project = Project.objects.filter(pk=project_id).first()
    if not project:
        raise NotFound("Project not found.")

    policy = TimesheetPolicy.get_current()
    working_hours_per_day = policy.daily_regular_hours + policy.break_duration_hours
    if working_hours_per_day <= Decimal("0.00"):
        working_hours_per_day = Decimal("9.00")

    first_monday, _ = week_bounds(reporting_date)
    last_monday, _ = week_bounds(leaving_date)
    last_sunday = last_monday + datetime.timedelta(days=6)

    entries_qs = (
        TimesheetEntry.objects.filter(
            row__timesheet__employee_id=employee_id,
            row__project_id=project_id,
            date__gte=reporting_date,
            date__lte=leaving_date,
        )
        .select_related("row__timesheet")
        .order_by("date")
    )

    missing_timing_dates = sorted(
        {
            e.date
            for e in entries_qs
            if e.hours > Decimal("0.00") and (e.start_time is None or e.end_time is None)
        }
    )
    if missing_timing_dates:
        dates_str = ", ".join(d.isoformat() for d in missing_timing_dates)
        raise ValidationError(
            {
                "timing": [
                    f"Please add From and To shift times (not total hours only) for worked date(s): {dates_str}."
                ]
            }
        )

    entries_by_date: dict[datetime.date, list[TimesheetEntry]] = {}
    for entry in entries_qs:
        entries_by_date.setdefault(entry.date, []).append(entry)

    weeks = []
    week_index = 1
    current_monday = first_monday
    while current_monday <= last_monday:
        week_days = []
        for i in range(7):
            d = current_monday + datetime.timedelta(days=i)
            day_entries = entries_by_date.get(d, []) if reporting_date <= d <= leaving_date else []
            day_hours = sum((e.hours for e in day_entries), Decimal("0.00"))
            worked_entries = [
                e for e in day_entries if e.hours > Decimal("0.00") and e.start_time and e.end_time
            ]
            if worked_entries:
                st = min(e.start_time for e in worked_entries)
                et = max(e.end_time for e in worked_entries)
            else:
                st = None
                et = None

            notes_combined = " | ".join(
                e.note.strip() for e in day_entries if e.note and e.note.strip()
            )
            week_days.append(
                {
                    "date": d,
                    "hours": day_hours,
                    "start_time": st,
                    "end_time": et,
                    "note": notes_combined,
                    "is_worked": day_hours > Decimal("0.00") and st is not None and et is not None,
                }
            )

        weeks.append(
            {
                "week_index": week_index,
                "sheet_name": f"Wk_{week_index}",
                "iso_week_no": current_monday.isocalendar().week,
                "week_start_date": current_monday,
                "days": week_days,
            }
        )
        week_index += 1
        current_monday += datetime.timedelta(days=7)

    return {
        "employee": user,
        "project": project,
        "policy": policy,
        "reporting_date": reporting_date,
        "leaving_date": leaving_date,
        "first_monday": first_monday,
        "last_sunday": last_sunday,
        "working_hours_per_day": working_hours_per_day,
        "weeks": weeks,
        "has_entries": len(entries_qs) > 0,
    }
