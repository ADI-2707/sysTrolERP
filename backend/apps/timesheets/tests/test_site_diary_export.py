import datetime
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.projects.models import Project
from apps.timesheets.models import Timesheet, TimesheetEntry, TimesheetRow


@pytest.mark.django_db
def test_site_diary_pdf_and_excel_export_success():
    emp = User.objects.create_user(
        email="onsite_lead@example.com",
        employee_code="SYS-0401",
        full_name="Onsite Lead",
        password="Password123!",
        designation="Lead Commissioning Engineer",
    )
    project = Project.objects.create(
        code="PRJ-OMN-2026",
        name="Oman Gas Compressor Plant",
        slug="prj-omn-2026",
        client_name="Oman Gas Co",
        site_country="Oman",
        site_city_or_plant="Sohar Port",
        site_timezone="Asia/Muscat",
    )

    monday = datetime.date(2026, 11, 23)
    timesheet = Timesheet.objects.create(
        employee=emp,
        week_start_date=monday,
    )
    row = TimesheetRow.objects.create(timesheet=timesheet, project=project)

    TimesheetEntry.objects.create(
        row=row,
        date=monday,
        hours=Decimal("11.50"),
        start_time=datetime.time(8, 0),
        end_time=datetime.time(19, 30),
        note="Pre-commissioning sensor loop check with client in-charge",
    )

    client = APIClient()
    client.force_authenticate(user=emp)

    url_pdf = f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}&format=pdf"
    res_pdf = client.get(url_pdf)
    assert res_pdf.status_code == 200
    assert res_pdf["Content-Type"] == "application/pdf"
    assert "attachment;" in res_pdf["Content-Disposition"]
    assert "Site_Diary_PRJ-OMN-2026_SYS-0401_20261123.pdf" in res_pdf["Content-Disposition"]
    assert res_pdf.content.startswith(b"%PDF-")
    assert b"/Subtype /Image" in res_pdf.content

    url_excel = f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}&format=excel"
    res_excel = client.get(url_excel)
    assert res_excel.status_code == 200
    assert (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        in res_excel["Content-Type"]
    )
    assert "Site_Diary_PRJ-OMN-2026_SYS-0401_20261123.xlsx" in res_excel["Content-Disposition"]
    assert res_excel.content.startswith(b"PK\x03\x04")


@pytest.mark.django_db
def test_site_diary_strict_project_isolation():
    emp = User.objects.create_user(
        email="multi_lead@example.com",
        employee_code="SYS-0402",
        full_name="Multi Lead",
        password="Password123!",
    )
    prj_a = Project.objects.create(
        code="PRJ-A",
        name="Project A",
        slug="prj-a",
        client_name="Client Alpha",
    )
    prj_b = Project.objects.create(
        code="PRJ-B",
        name="Project B",
        slug="prj-b",
        client_name="Client Beta",
    )
    prj_c = Project.objects.create(
        code="PRJ-C",
        name="Project C",
        slug="prj-c",
        client_name="Client Gamma",
    )

    monday = datetime.date(2026, 11, 23)
    timesheet = Timesheet.objects.create(employee=emp, week_start_date=monday)
    row_a = TimesheetRow.objects.create(timesheet=timesheet, project=prj_a)
    TimesheetEntry.objects.create(
        row=row_a, date=monday, hours=Decimal("8.00"), note="Work for Alpha only"
    )

    client = APIClient()
    client.force_authenticate(user=emp)

    res_a = client.get(
        f"/api/timesheets/{timesheet.id}/site-diary/?project_id={prj_a.id}&format=pdf"
    )
    assert res_a.status_code == 200

    res_c_unrelated = client.get(
        f"/api/timesheets/{timesheet.id}/site-diary/?project_id={prj_c.id}&format=pdf"
    )
    assert res_c_unrelated.status_code == 400
    assert "No recorded entries" in res_c_unrelated.json()["fields"]["project_id"][0]


@pytest.mark.django_db
def test_site_diary_permission_isolation_and_admin_access():
    emp_owner = User.objects.create_user(
        email="owner@example.com",
        employee_code="SYS-0403",
        full_name="Owner User",
        password="Password123!",
    )
    emp_intruder = User.objects.create_user(
        email="intruder@example.com",
        employee_code="SYS-0404",
        full_name="Intruder User",
        password="Password123!",
    )
    admin_user = User.objects.create_user(
        email="admin@example.com",
        employee_code="SYS-0405",
        full_name="Admin User",
        role="ADMIN",
        password="Password123!",
    )
    project = Project.objects.create(code="PRJ-SEC", name="Security Prj", slug="prj-sec")

    monday = datetime.date(2026, 11, 23)
    timesheet = Timesheet.objects.create(employee=emp_owner, week_start_date=monday)
    row = TimesheetRow.objects.create(timesheet=timesheet, project=project)
    TimesheetEntry.objects.create(row=row, date=monday, hours=Decimal("8.00"))

    intruder_client = APIClient()
    intruder_client.force_authenticate(user=emp_intruder)
    res_forbidden = intruder_client.get(
        f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}"
    )
    assert res_forbidden.status_code == 403

    admin_client = APIClient()
    admin_client.force_authenticate(user=admin_user)
    res_admin = admin_client.get(
        f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}"
    )
    assert res_admin.status_code == 200
    assert res_admin.content.startswith(b"%PDF-")


@pytest.mark.django_db
def test_site_diary_future_week_rejected():
    emp = User.objects.create_user(
        email="future_tester@example.com",
        employee_code="SYS-0499",
        full_name="Future Tester",
        password="Password123!",
    )
    project = Project.objects.create(code="PRJ-FUT", name="Future Prj", slug="prj-fut")
    future_monday = datetime.date(2099, 1, 5)
    timesheet = Timesheet.objects.create(employee=emp, week_start_date=future_monday)
    row = TimesheetRow.objects.create(timesheet=timesheet, project=project)
    TimesheetEntry.objects.create(row=row, date=future_monday, hours=Decimal("8.00"))

    client = APIClient()
    client.force_authenticate(user=emp)
    res = client.get(f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}")
    assert res.status_code == 400
    assert "future week" in str(res.json()).lower()


@pytest.mark.django_db
def test_site_diary_status_watermark_lifecycle():
    from apps.timesheets.models import TimesheetWeekStatus

    emp = User.objects.create_user(
        email="watermark_tester@example.com",
        employee_code="SYS-0498",
        full_name="Watermark Tester",
        password="Password123!",
    )
    project = Project.objects.create(code="PRJ-WM", name="Watermark Prj", slug="prj-wm")
    monday = datetime.date(2026, 11, 23)
    timesheet = Timesheet.objects.create(
        employee=emp,
        week_start_date=monday,
        status=TimesheetWeekStatus.OPEN,
    )
    row = TimesheetRow.objects.create(timesheet=timesheet, project=project)
    TimesheetEntry.objects.create(row=row, date=monday, hours=Decimal("8.00"))

    client = APIClient()
    client.force_authenticate(user=emp)

    res_open = client.get(f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}")
    assert res_open.status_code == 200
    assert res_open.content.startswith(b"%PDF-")

    timesheet.status = TimesheetWeekStatus.SUBMITTED
    timesheet.save(update_fields=["status"])
    res_sub = client.get(f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}")
    assert res_sub.status_code == 200

    timesheet.status = TimesheetWeekStatus.APPROVED
    timesheet.save(update_fields=["status"])
    res_app = client.get(f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}")
    assert res_app.status_code == 200


@pytest.mark.django_db
def test_site_diary_custom_range_zero_entries_for_assigned_project():
    from apps.projects.models import ProjectAssignment

    emp = User.objects.create_user(
        email="range_zero@example.com",
        employee_code="SYS-0501",
        full_name="Range Zero Tester",
        password="Password123!",
    )
    project = Project.objects.create(code="PRJ-Z1", name="Zero Entry Prj", slug="prj-z1")
    unrelated_project = Project.objects.create(code="PRJ-Z2", name="Unrelated Prj", slug="prj-z2")
    ProjectAssignment.objects.create(project=project, employee=emp)

    client = APIClient()
    client.force_authenticate(user=emp)

    res_assigned = client.get(
        f"/api/timesheets/site-diary/?project_id={project.id}&start_date=2026-11-23&end_date=2026-11-24&format=pdf"
    )
    assert res_assigned.status_code == 200
    assert res_assigned.content.startswith(b"%PDF-")

    res_unassigned = client.get(
        f"/api/timesheets/site-diary/?project_id={unrelated_project.id}&start_date=2026-11-23&end_date=2026-11-24&format=pdf"
    )
    assert res_unassigned.status_code == 400
    assert "not assigned" in res_unassigned.json()["fields"]["project_id"][0]


@pytest.mark.django_db
def test_site_diary_export_with_timing_metadata():
    import io

    from openpyxl import load_workbook

    emp = User.objects.create_user(
        email="timing_export@example.com",
        employee_code="SYS-0601",
        full_name="Timing Exporter",
        password="Password123!",
        designation="Commissioning Lead",
    )
    project = Project.objects.create(
        code="PRJ-TIMING-1",
        name="Turbine Commissioning",
        slug="prj-timing-1",
        site_country="UAE",
        site_city_or_plant="Dubai Industrial Park",
    )

    monday = datetime.date(2026, 11, 23)
    timesheet = Timesheet.objects.create(
        employee=emp,
        week_start_date=monday,
    )
    row = TimesheetRow.objects.create(timesheet=timesheet, project=project)

    TimesheetEntry.objects.create(
        row=row,
        date=monday,
        hours=Decimal("11.00"),
        start_time=datetime.time(8, 30),
        end_time=datetime.time(19, 30),
        note="Turbine alignment test",
    )

    client = APIClient()
    client.force_authenticate(user=emp)

    url_pdf = f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}&format=pdf"
    res_pdf = client.get(url_pdf)
    assert res_pdf.status_code == 200
    assert res_pdf.content.startswith(b"%PDF-")
    assert b"/Subtype /Image" in res_pdf.content

    url_excel = f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}&format=excel"
    res_excel = client.get(url_excel)
    assert res_excel.status_code == 200

    wb = load_workbook(io.BytesIO(res_excel.content))
    assert wb.sheetnames == ["Wk_1"]
    ws = wb["Wk_1"]
    assert len(ws._images) == 0
    assert ws["A1"].value == "Turbine Commissioning"
    assert ws["A2"].value == "SITE TIME SHEET (STS)"
    assert ws["H3"].value == "Timing Exporter"
    assert ws["H5"].value == "SYS-0601"
    assert ws["I4"].value == monday.isocalendar().week
    assert ws["D11"].value == datetime.time(8, 30)
    assert ws["E11"].value == datetime.time(19, 30)
    assert ws["C11"].value == "=MOD(E11-D11,1)"
    assert ws["F11"].value == "Turbine alignment test"
    assert ws["F12"].value == "N/A"
    assert ws["A18"].value == "Total"
    assert ws["A19"].value == "Total Man Days"
    assert ws["B19"].value == "=B18/$I$8"
    assert ws["C19"].value == "=C18/$I$8"

    all_values = [
        str(val)
        for row_vals in ws.iter_rows(values_only=True)
        for val in row_vals
        if val is not None
    ]
    assert not any("Phase / Core Step" in v for v in all_values)
    assert not any("Overtime" in v for v in all_values)


@pytest.mark.django_db
def test_site_diary_excel_rejects_missing_from_to_timing():
    emp = User.objects.create_user(
        email="no_timing_excel@example.com",
        employee_code="SYS-0602",
        full_name="No Timing Exporter",
        password="Password123!",
    )
    project = Project.objects.create(
        code="PRJ-NOTIM-1",
        name="Missing Timing Plant",
        slug="prj-notim-1",
        client_name="Client X",
    )
    monday = datetime.date(2026, 11, 23)
    timesheet = Timesheet.objects.create(employee=emp, week_start_date=monday)
    row = TimesheetRow.objects.create(timesheet=timesheet, project=project)
    TimesheetEntry.objects.create(
        row=row,
        date=monday,
        hours=Decimal("8.00"),
        note="Logged total hours only",
    )

    client = APIClient()
    client.force_authenticate(user=emp)
    res = client.get(
        f"/api/timesheets/{timesheet.id}/site-diary/?project_id={project.id}&format=excel"
    )
    assert res.status_code == 400
    assert "from and to" in str(res.json()).lower()


@pytest.mark.django_db
def test_site_diary_excel_excludes_other_project_entries_and_counts_saturday_week():
    import io

    from openpyxl import load_workbook

    emp = User.objects.create_user(
        email="sat_reporter@example.com",
        employee_code="SYS-0603",
        full_name="Saturday Reporter",
        password="Password123!",
    )
    site_project = Project.objects.create(
        code="PRJ-SITE-ONLY",
        name="CGL2 Line",
        slug="prj-site-only",
        client_name="Al Ghurair Iron & Steel",
        site_city_or_plant="Abu Dhabi",
        site_country="UAE",
    )
    other_project = Project.objects.create(
        code="PRJ-OTHER",
        name="Other Office Work",
        slug="prj-other",
        client_name="Internal",
    )

    week1_monday = datetime.date(2026, 11, 16)
    ts1 = Timesheet.objects.create(employee=emp, week_start_date=week1_monday)
    other_row = TimesheetRow.objects.create(timesheet=ts1, project=other_project)
    TimesheetEntry.objects.create(
        row=other_row,
        date=datetime.date(2026, 11, 18),
        hours=Decimal("8.00"),
        start_time=datetime.time(9, 0),
        end_time=datetime.time(18, 0),
        note="Must not appear in site diary",
    )
    site_row1 = TimesheetRow.objects.create(timesheet=ts1, project=site_project)
    TimesheetEntry.objects.create(
        row=site_row1,
        date=datetime.date(2026, 11, 21),
        hours=Decimal("8.00"),
        start_time=datetime.time(9, 30),
        end_time=datetime.time(18, 30),
        note="Reached site on Saturday",
    )

    week2_monday = datetime.date(2026, 11, 23)
    ts2 = Timesheet.objects.create(employee=emp, week_start_date=week2_monday)
    site_row2 = TimesheetRow.objects.create(timesheet=ts2, project=site_project)
    TimesheetEntry.objects.create(
        row=site_row2,
        date=datetime.date(2026, 11, 23),
        hours=Decimal("8.00"),
        start_time=datetime.time(9, 30),
        end_time=datetime.time(18, 30),
        note="PLC loop test",
    )

    client = APIClient()
    client.force_authenticate(user=emp)
    url = (
        f"/api/timesheets/site-diary/?project_id={site_project.id}"
        "&site_reporting_date=2026-11-21&site_leaving_date=2026-11-25&format=excel"
    )
    res = client.get(url)
    assert res.status_code == 200

    wb = load_workbook(io.BytesIO(res.content))
    assert wb.sheetnames == ["Wk_1", "Wk_2"]

    ws1 = wb["Wk_1"]
    assert ws1["A1"].value == "Al Ghurair Iron & Steel"
    assert ws1["B3"].value == "Al Ghurair Iron & Steel"
    assert ws1["B6"].value == "Abu Dhabi, UAE"
    assert ws1["H3"].value == "Saturday Reporter"
    assert ws1["H5"].value == "SYS-0603"
    assert ws1["I4"].value == week1_monday.isocalendar().week
    assert ws1["I6"].value.date() == week1_monday
    assert ws1["E7"].value.date() == datetime.date(2026, 11, 21)
    assert ws1["H6"].value.date() == datetime.date(2026, 11, 25)
    assert ws1["I8"].value == 9
    assert ws1["F13"].value == "N/A"
    assert ws1["D16"].value == datetime.time(9, 30)
    assert ws1["E16"].value == datetime.time(18, 30)
    assert ws1["F16"].value == "Reached site on Saturday"
    assert not any(
        "Must not appear in site diary" in str(v)
        for row_vals in ws1.iter_rows(values_only=True)
        for v in row_vals
        if v is not None
    )

    ws2 = wb["Wk_2"]
    assert ws2["I4"].value == week2_monday.isocalendar().week
    assert ws2["I6"].value.date() == week2_monday
    assert ws2["F11"].value == "PLC loop test"
