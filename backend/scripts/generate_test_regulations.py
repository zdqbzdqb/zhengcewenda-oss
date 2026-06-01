#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成测试用法规汇编Word文档 - 使用标准Word标题样式"""
import sys
sys.stdout.reconfigure(encoding='utf-8')

from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

def set_heading_style(paragraph, level=1):
    """设置段落的标题样式（Heading 1/2/3）"""
    paragraph.style = f'Heading {level}'

def add_normal_para(doc, text):
    p = doc.add_paragraph(text)
    p.style = 'Normal'
    return p

def add_table(doc, headers, rows, title=None):
    if title:
        p = doc.add_paragraph(title)
        p.style = 'Normal'
        p.runs[0].bold = True
        p.runs[0].font.size = Pt(11)
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = 'Table Grid'
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    hdr = table.rows[0]
    for i, h in enumerate(headers):
        cell = hdr.cells[i]
        cell.text = h
        for run in cell.paragraphs[0].runs:
            run.bold = True
            run.font.size = Pt(10)
    for ri, row_data in enumerate(rows):
        row = table.rows[ri + 1]
        for ci, cell_text in enumerate(row_data):
            row.cells[ci].text = str(cell_text)
            for run in row.cells[ci].paragraphs[0].runs:
                run.font.size = Pt(9)
    return table

def build_document():
    doc = Document()

    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.left_margin = Cm(3)
    section.right_margin = Cm(2.5)
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2)

    # ====== 封面 ======
    doc.add_paragraph()
    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = title_p.add_run('某公司采购管理法规汇编')
    run.bold = True
    run.font.size = Pt(22)

    sub_p = doc.add_paragraph()
    sub_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub_p.add_run('（内部使用）').font.size = Pt(14)

    info_p = doc.add_paragraph()
    info_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    info_p.add_run('2026年版').font.size = Pt(12)

    doc.add_page_break()

    # ====== 第一章 政府来购法 ======
    h = doc.add_heading('第一章 政府采购法', level=1)
    set_heading_style(h, 1)

    h2 = doc.add_heading('第一节 总则', level=2)
    set_heading_style(h2, 2)

    add_normal_para(doc, '为规范政府采购行为，提高政府采购资金的使用效益，维护国家利益和社会公共利益，保护政府采购当事人的合法权益，促进廉政建设，制定本法。')

    add_normal_para(doc, '本法所称政府采购，是指各级国家机关、事业单位和团体组织，使用财政性资金采购依法制定的集中采购目录以内的或者采购限额标准以上的货物、工程和服务的行为。')

    h2b = doc.add_heading('第二节 采购方式', level=2)
    set_heading_style(h2b, 2)

    # 采购方式金额阈值表格
    add_table(doc,
        ['采购类型', '公开招标限额', '竞争性谈判', '询价采购', '单一来源'],
        [
            ['货物类（单项/批量）', '≥200万元', '100-200万元', '≤100万元', '特殊情形'],
            ['服务类', '≥100万元', '50-100万元', '≤50万元', '特殊情形'],
            ['工程类', '≥60万元', '30-60万元', '≤30万元', '特殊情形'],
            ['IT类', '≥100万元', '100-200万元', '≤50万元', '特殊情形'],
        ],
        '表1-1 采购方式适用金额标准（单位：人民币万元）'
    )

    doc.add_paragraph()

    h2c = doc.add_heading('第三节 采购程序', level=2)
    set_heading_style(h2c, 2)
    add_normal_para(doc, '政府采购应当严格按照批准的预算执行。')
    add_normal_para(doc, '采购人应当根据政府采购政策、采购预算、采购资金预算、采购品目分类表和采购清单编制政府采购计划。')

    # ====== 第二章 招标投标法 ======
    h1b = doc.add_heading('第二章 招标投标法', level=1)
    set_heading_style(h1b, 1)

    h2d = doc.add_heading('第一节 招标', level=2)
    set_heading_style(h2d, 2)
    add_normal_para(doc, '在中华人民共和国境内进行招标投标活动，适用本法。')

    # 招标流程表格
    add_table(doc,
        ['阶段', '主要工作', '责任部门', '时限（工作日）'],
        [
            ['招标准备', '编制招标文件', '业务部门', '5'],
            ['招标公告', '发布招标公告', '采购部门', '3'],
            ['投标', '供应商递交投标文件', '供应商', '15'],
            ['开标', '公开开标', '采购部门', '1'],
            ['评标', '评审委员会评审', '评标委员会', '7'],
            ['定标', '确定中标人', '采购委员会', '3'],
            ['公示', '中标结果公示', '采购部门', '5'],
        ],
        '表2-1 公开招标主要流程节点'
    )
    doc.add_paragraph()

    h2e = doc.add_heading('第二节 投标', level=2)
    set_heading_style(h2e, 2)
    add_normal_para(doc, '投标人应当按照招标文件的要求编制投标文件。投标文件应当对招标文件提出的实质性要求和条件作出响应。')

    # ====== 第三章 采购方式管理规程 ======
    h1c = doc.add_heading('第三章 采购方式管理规程', level=1)
    set_heading_style(h1c, 1)

    h2f = doc.add_heading('第一节 公开招标', level=2)
    set_heading_style(h2f, 2)
    add_normal_para(doc, '公开招标应作为政府采购的主要方式。采购人或采购代理机构应当按照规定编制招标文件，并向社会公开发布招标公告。')

    h2g = doc.add_heading('第二节 竞争性谈判', level=2)
    set_heading_style(h2g, 2)
    add_normal_para(doc, '符合下列情形之一的，可以采用竞争性谈判方式采购：')
    add_normal_para(doc, '（一）招标后没有供应商投标或者没有合格标的或者重新招标未能成立的；')
    add_normal_para(doc, '（二）技术复杂或者性质特殊，不能确定详细规格或者具体要求的；')
    add_normal_para(doc, '（三）采用招标所需时间不能满足用户紧急需要的；')
    add_normal_para(doc, '（四）不能事先计算出价格总额的。')

    # 供应商表格
    add_table(doc,
        ['序号', '供应商名称', '联系人', '资质等级', '主要业务'],
        [
            ['1', '某某咨询有限公司', '张经理', 'AAA', '管理咨询'],
            ['2', '某某会计师事务所', '李经理', 'AAA', '财务审计'],
            ['3', '某某管理顾问公司', '王经理', 'AA', '战略咨询'],
        ],
        '表3-1 竞争性谈判候选供应商库'
    )
    doc.add_paragraph()

    h2h = doc.add_heading('第三节 单一来源采购', level=2)
    set_heading_style(h2h, 2)
    add_normal_para(doc, '符合下列情形之一的，可以采用单一来源方式采购：')
    add_normal_para(doc, '（一）只能从唯一供应商处采购的；')
    add_normal_para(doc, '（二）发生了不可预见的紧急情况不能从其他供应商处采购的；')
    add_normal_para(doc, '（三）必须保证原有采购项目一致性或者服务配套的要求，需要继续从原供应商处添购的。')

    # 单一来源论证表格
    add_table(doc,
        ['论证项目', '具体内容', '结论'],
        [
            ['唯一性论证', '国内仅有一家供应商具备该产品/服务资质', '成立'],
            ['不可替代性', '该产品/服务具有不可替代的独特性', '成立'],
            ['保密需要', '涉及商业秘密，更换供应商将造成重大损失', '成立'],
            ['建议', '建议批准单一来源采购方式', '同意'],
        ],
        '表3-2 单一来源采购论证表'
    )
    doc.add_paragraph()

    # ====== 第四章 采购限额标准 ======
    h1d = doc.add_heading('第四章 采购限额标准', level=1)
    set_heading_style(h1d, 1)

    h2i = doc.add_heading('第一节 集中采购限额', level=2)
    set_heading_style(h2i, 2)
    add_normal_para(doc, '集中采购限额以上的项目，须按规定委托集中采购机构代理采购。')

    # 限额标准表格
    add_table(doc,
        ['采购类别', '集中采购限额', '分散采购限额', '适用方式'],
        [
            ['办公设备/耗材', '10万元', '10-50万元', '询价/单一来源'],
            ['办公家具', '10万元', '10-30万元', '询价'],
            ['IT设备/软件', '20万元', '20-100万元', '竞争性谈判/招标'],
            ['咨询服务', '20万元', '20-50万元', '竞争性谈判'],
            ['维修工程', '30万元', '30-100万元', '竞争性谈判/招标'],
            ['装修装饰', '60万元', '60-200万元', '招标'],
        ],
        '表4-1 各类采购限额标准（单位：人民币万元）'
    )
    doc.add_paragraph()

    h2j = doc.add_heading('第二节 询价采购', level=2)
    set_heading_style(h2j, 2)
    add_normal_para(doc, '采购的货物规格、标准统一、现货货源充足且价格变化幅度小的政府采购项目，可以采用询价方式采购。')
    add_normal_para(doc, '询价小组根据采购需求，从符合相应资格条件的供应商名单中确定不少于三家的供应商，并向其发出询价通知书。')

    # ====== 第五章 附则 ======
    h1e = doc.add_heading('第五章 附则', level=1)
    set_heading_style(h1e, 1)

    h2k = doc.add_heading('第一节 术语定义', level=2)
    set_heading_style(h2k, 2)

    terms = [
        ('政府采购', '各级国家机关、事业单位和团体组织，使用财政性资金采购依法制定的集中采购目录以内的或者采购限额标准以上的货物、工程和服务的行为。'),
        ('集中采购', '采购代理机构代理采购人进行有组织的采购活动。'),
        ('分散采购', '采购人自行组织或委托采购代理机构代理的非集中采购活动。'),
        ('公开招标', '以招标公告的方式邀请不特定的供应商参加投标。'),
        ('竞争性谈判', '采购人或代理机构邀请相关供应商就采购事宜进行谈判的采购方式。'),
        ('单一来源', '向唯一供应商进行采购的方式。'),
        ('询价采购', '向有关供应商询价，择优确定供应商的采购方式。'),
    ]
    for term, defn in terms:
        p = doc.add_paragraph()
        r1 = p.add_run(f'{term}：')
        r1.bold = True
        r1.font.size = Pt(11)
        r2 = p.add_run(defn)
        r2.font.size = Pt(10)

    h2l = doc.add_heading('第二节 法规层级', level=2)
    set_heading_style(h2l, 2)

    # 层级架构表
    add_table(doc,
        ['层级', '法规名称', '发布机关', '生效日期'],
        [
            ['第一层', '中华人民共和国政府采购法', '全国人大', '2003-01-01'],
            ['第二层', '政府采购法实施条例', '国务院', '2015-03-01'],
            ['第三层', '政府采购货物和服务招标投标管理办法', '财政部', '2017-10-01'],
            ['第四层', '某公司采购管理规程（内部）', '公司', '2026-01-01'],
        ],
        '表5-1 采购法规体系层级架构'
    )

    out_path = 'D:/workplace/policy-guide-system/backend/uploads/imports/测试法规汇编_含表格_标准样式.docx'
    doc.save(out_path)
    print(f'已生成: {out_path}')
    return out_path

if __name__ == '__main__':
    build_document()
