import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '1qaz2wsx',
  database: 'policy_guide'
});

const nodeData = {
  'open_tender': {
    '需求部门确认采购需求并制定技术参数': {
      detailed_description: '需求部门根据实际业务需要，明确采购项目的技术规格、数量、质量要求等，形成完整的采购需求文档。此阶段需与使用部门充分沟通，确保需求准确、完整。',
      required_materials: ['采购需求申请表', '技术规格书', '市场调研报告', '预算审批表'],
      responsible_person: '需求部门负责人',
      output_documents: ['采购需求确认书', '技术参数清单'],
      quality_standards: '需求描述清晰完整，技术参数具有可操作性，不含有倾向性或排他性条款',
      common_issues: ['需求描述过于笼统', '技术参数设置具有倾向性', '未进行充分市场调研'],
      tips: '建议提前与潜在供应商进行技术交流，了解市场最新技术和价格水平',
      risk_description: '需求描述不清导致招标范围模糊，可能造成后续变更或争议。建议明确技术参数和验收标准。'
    },
    '采购部门编制招标文件': {
      detailed_description: '采购部门根据需求部门提供的采购需求，编制完整的招标文件。招标文件应包括投标人须知、评标办法、合同条款及技术规格等内容。',
      required_materials: ['采购需求确认书', '标准招标文件模板', '合同草案', '评标标准'],
      responsible_person: '采购部门项目经理',
      output_documents: ['招标文件（含技术部分和商务部分）'],
      quality_standards: '招标文件内容完整、条款公平合理，符合政府采购法律法规要求',
      common_issues: ['资格条件设置过高', '评分标准不够量化', '合同条款存在倾向性'],
      tips: '编制完成后建议组织专家进行内部评审，确保招标文件质量',
      risk_description: '招标文件条款不完整或存在倾向性描述，可能引发质疑投诉。需确保公平竞争原则。'
    },
    '发布招标公告（≥20日）': {
      detailed_description: '在指定的政府采购媒体上发布招标公告，公告期限不得少于20日。公告内容应包括项目概况、投标人资格要求、获取招标文件的方式等。',
      required_materials: ['招标文件终稿', '公告发布申请表', '预算批复文件'],
      responsible_person: '采购部门信息发布专员',
      output_documents: ['招标公告', '发布确认回执'],
      quality_standards: '公告内容准确完整，发布时间符合法定要求（不少于20日）',
      common_issues: ['公告时间不足20日', '发布媒体不符合规定', '公告内容有误'],
      tips: '建议提前准备公告草稿，审批通过后立即发布，确保满足时间要求',
      risk_description: '公告期限不足20日违反法规要求，可能导致招标无效。必须保证法定公示期。'
    },
    '投标报名及资格审查': {
      detailed_description: '投标人按公告要求提交报名材料，采购部门或招标代理机构对投标人进行资格审查，确认其是否满足招标文件规定的资格条件。',
      required_materials: ['营业执照', '资质证书', '财务报表', '信用记录证明', '社保证明'],
      responsible_person: '资格审查专员',
      output_documents: ['资格审查报告', '合格投标人名单'],
      quality_standards: '资格审查标准统一、程序规范，审查结果有书面记录',
      common_issues: ['审查标准不一致', '对同一条件不同处理', '审查记录不完整'],
      tips: '建议使用标准化审查表格，逐项核对并记录审查结果',
      risk_description: '资格审查标准不一致可能排除合格供应商。需严格按照招标文件载明的资格条件审查。'
    },
    '开标评标': {
      detailed_description: '在招标文件规定的时间和地点公开开标，评标委员会按照招标文件规定的评标方法和标准进行评审，确定中标候选人。',
      required_materials: ['投标文件', '评标办法', '评分表', '评委签到表'],
      responsible_person: '评标委员会（5人以上单数）',
      output_documents: ['评标报告', '中标候选人推荐表', '评分汇总表'],
      quality_standards: '开标过程公开透明，评标过程严格遵循招标文件规定的标准和方法',
      common_issues: ['评委组成不合规', '评标标准执行不一致', '评标记录不完整'],
      tips: '评标前组织评委培训，统一评分尺度和注意事项',
      risk_description: '评标过程不透明或评标委员会组成不合规，可能影响结果公正性。全程需有监督记录。'
    },
    '中标公示（≥3日）': {
      detailed_description: '评标结束后，在指定媒体上公示中标候选人，公示期不少于3日。公示内容包括中标候选人名称、投标报价、评标得分等。',
      required_materials: ['评标报告', '中标候选人名单', '公示发布申请表'],
      responsible_person: '采购部门信息发布专员',
      output_documents: ['中标候选人公示', '公示期间质疑处理记录'],
      quality_standards: '公示内容完整准确，公示期不少于3个工作日',
      common_issues: ['公示期不足3日', '公示信息不完整', '未及时处理质疑'],
      tips: '公示期间应安排专人负责接收和处理供应商的质疑',
      risk_description: '公示期间收到质疑未及时处理，可能影响合同签订进度。需建立快速响应机制。'
    },
    '发出中标通知书': {
      detailed_description: '公示期满且无异议或异议已妥善处理后，向中标人发出中标通知书，同时通知未中标人。',
      required_materials: ['中标结果确认书', '中标通知书模板', '未中标结果通知书'],
      responsible_person: '采购部门项目经理',
      output_documents: ['中标通知书', '未中标结果通知书'],
      quality_standards: '通知书内容准确无误，与评标结果一致',
      common_issues: ['通知书内容有误', '发放不及时', '未同时通知未中标人'],
      tips: '建议使用标准化模板，仔细核对中标金额、项目名称等关键信息',
      risk_description: '通知书内容与实际中标结果不一致，可能引发法律纠纷。需仔细核对信息。'
    },
    '签订合同': {
      detailed_description: '中标通知书发出后30日内，采购人与中标人按照招标文件和中标人的投标文件订立书面合同。合同不得对招标文件和中标人的投标文件作实质性修改。',
      required_materials: ['中标通知书', '招标文件', '投标文件', '合同草案', '法律审核意见'],
      responsible_person: '采购人授权代表',
      output_documents: ['政府采购合同', '合同备案表'],
      quality_standards: '合同条款与招标文件和投标文件一致，签订程序合法合规',
      common_issues: ['合同条款与招标文件不一致', '超期未签订合同', '未进行法律审核'],
      tips: '签订前务必进行法律审核，确保合同条款无法律风险',
      risk_description: '合同条款与招标文件不一致，可能违反政府采购法。必须确保合同与招投标文件一致。'
    }
  },
  'invite_tender': {
    '需求部门确认采购需求并制定技术参数': {
      detailed_description: '需求部门根据项目需要明确采购需求和技术参数，作为邀请招标的基础。技术参数应具备广泛适用性，不限制潜在投标人的范围。',
      required_materials: ['采购需求申请表', '技术规格书', '预算审批表'],
      responsible_person: '需求部门负责人',
      output_documents: ['采购需求确认书', '技术参数清单'],
      quality_standards: '技术参数描述准确、完整，具有广泛适用性',
      common_issues: ['技术参数过于特定', '需求描述不够清晰'],
      tips: '可参考以往类似项目的技术参数设置',
      risk_description: '技术参数设置过于特定可能限制竞争范围。应确保参数具有广泛适用性。'
    },
    '采购部门编制招标文件并确定邀请供应商名单': {
      detailed_description: '采购部门编制招标文件，同时从合格供应商库中随机抽取或择优确定邀请供应商名单。邀请的供应商不得少于3家。',
      required_materials: ['采购需求确认书', '招标文件模板', '供应商库名单'],
      responsible_person: '采购部门项目经理',
      output_documents: ['招标文件', '邀请供应商名单及选择依据'],
      quality_standards: '供应商选择程序规范，有书面记录，确保公平竞争',
      common_issues: ['选择过程不透明', '供应商数量不足3家'],
      tips: '建议从供应商库中随机抽取，确保公平性',
      risk_description: '邀请名单选择不当可能导致优质供应商遗漏。建议建立供应商库并定期更新。'
    },
    '向特定供应商发出投标邀请书': {
      detailed_description: '向确定的邀请供应商发出投标邀请书，邀请书应包括项目概况、获取招标文件的方式、投标截止时间等关键信息。',
      required_materials: ['招标文件', '邀请书模板', '供应商联系信息'],
      responsible_person: '采购部门信息发布专员',
      output_documents: ['投标邀请书', '送达确认回执'],
      quality_standards: '邀请书内容完整，送达确认有据可查',
      common_issues: ['邀请书信息不完整', '未保留送达凭证'],
      tips: '建议使用挂号信或快递等可追踪的送达方式',
      risk_description: '邀请书发送确认不到位可能导致供应商未收到通知。需保留送达凭证。'
    },
    '供应商递交投标文件': {
      detailed_description: '受邀供应商在投标截止时间前递交密封的投标文件。采购部门应指定专人负责接收、登记和妥善保管。',
      required_materials: ['密封的投标文件'],
      responsible_person: '采购部门接收人员',
      output_documents: ['投标文件接收登记表'],
      quality_standards: '接收程序规范，文件密封完好检查有记录',
      common_issues: ['接收登记不完整', '密封检查不规范'],
      tips: '设置专用投标文件存放区域，确保安全性',
      risk_description: '投标文件密封或递交程序不合规可能影响有效性。需严格按照规定程序操作。'
    },
    '评标委员会组织开标评标': {
      detailed_description: '在招标文件规定的时间和地点组织开标，评标委员会按照招标文件规定的评标方法和标准进行评审。',
      required_materials: ['投标文件', '评标办法', '评分表'],
      responsible_person: '评标委员会',
      output_documents: ['评标报告', '评分汇总表'],
      quality_standards: '评标过程规范，评分有据可查',
      common_issues: ['评委与供应商有利益关联'],
      tips: '评标前核查评委是否存在需要回避的情形',
      risk_description: '评标专家与供应商存在利益关联可能影响公正性。需执行回避制度。'
    },
    '发出中标通知书': {
      detailed_description: '评标结束后，向中标供应商发出中标通知书，同时通知未中标供应商。',
      required_materials: ['评标报告', '中标通知书模板'],
      responsible_person: '采购部门项目经理',
      output_documents: ['中标通知书', '未中标结果通知书'],
      quality_standards: '通知书内容准确，与评标结果一致',
      common_issues: ['通知书内容有歧义'],
      tips: '发出前仔细核对所有关键信息',
      risk_description: '未中标供应商可能对结果提出质疑。需保存完整评标过程记录。'
    },
    '签订合同': {
      detailed_description: '中标通知书发出后30日内，按照招标文件和中标人的投标文件签订书面合同。',
      required_materials: ['中标通知书', '招标文件', '投标文件', '合同草案'],
      responsible_person: '采购人授权代表',
      output_documents: ['政府采购合同'],
      quality_standards: '合同条款与招标文件一致，签订程序合法',
      common_issues: ['合同金额超出预算'],
      tips: '签订前确认资金到位情况',
      risk_description: '合同金额超出预算需重新审批。签订合同前应确认资金到位情况。'
    }
  },
  'competitive_negotiation': {
    '需求部门确认采购需求并制定技术参数': {
      detailed_description: '需求部门明确竞争性谈判项目的需求和技术参数。由于谈判过程中需求可能发生变化，此阶段应锁定核心需求，同时保留一定灵活性。',
      required_materials: ['采购需求申请表', '技术规格书', '预算审批表'],
      responsible_person: '需求部门负责人',
      output_documents: ['采购需求确认书'],
      quality_standards: '核心需求明确，技术参数具有可操作性',
      common_issues: ['需求变更频繁', '核心需求不明确'],
      tips: '提前识别哪些需求是刚性的，哪些可以灵活调整',
      risk_description: '谈判项目需求变更频繁可能导致谈判范围不清。需提前锁定核心需求。'
    },
    '采购部门编制竞争性谈判文件': {
      detailed_description: '采购部门根据需求编制竞争性谈判文件，包括供应商资格条件、谈判程序、评审标准等。评审标准应量化，便于谈判小组进行客观评价。',
      required_materials: ['采购需求确认书', '谈判文件模板', '评审标准'],
      responsible_person: '采购部门项目经理',
      output_documents: ['竞争性谈判文件'],
      quality_standards: '谈判文件内容完整，评审标准量化可操作',
      common_issues: ['评审标准不够量化', '谈判程序描述不清'],
      tips: '评审标准建议设置权重和量化指标',
      risk_description: '谈判文件评分标准不明确可能导致评审争议。应设置量化的评审指标。'
    },
    '邀请不少于3家供应商参加谈判': {
      detailed_description: '从符合相应资格条件的供应商名单中确定不少于3家的供应商参加谈判，并向其发出谈判邀请和谈判文件。',
      required_materials: ['供应商资格预审结果', '谈判文件', '邀请书'],
      responsible_person: '采购部门项目经理',
      output_documents: ['谈判邀请函', '供应商确认回执'],
      quality_standards: '邀请供应商数量不少于3家，资格预审程序规范',
      common_issues: ['供应商数量不足', '资格预审不严格'],
      tips: '提前建立潜在供应商名单，确保数量充足',
      risk_description: '邀请供应商数量不足3家违反规定。需确保满足最低数量要求。'
    },
    '谈判小组与供应商逐一进行谈判': {
      detailed_description: '谈判小组所有成员集中与单一供应商分别进行谈判。谈判过程中，谈判小组可以根据谈判文件和谈判情况对采购需求的技术、服务要求以及合同草案条款进行实质性变动。',
      required_materials: ['谈判文件', '供应商响应文件', '谈判记录表'],
      responsible_person: '谈判小组',
      output_documents: ['谈判记录', '实质性变动通知'],
      quality_standards: '谈判过程保密，各轮谈判内容不得泄露',
      common_issues: ['谈判信息泄露', '变动内容未书面通知所有供应商'],
      tips: '每轮谈判后形成书面记录，由谈判双方签字确认',
      risk_description: '谈判过程信息泄露可能导致不公平竞争。需确保各轮谈判内容保密。'
    },
    '供应商最后报价并提交': {
      detailed_description: '谈判结束后，谈判小组要求所有继续参加谈判的供应商在规定时间内进行最后报价。最后报价是确定成交供应商的重要依据。',
      required_materials: ['最后报价通知', '报价单'],
      responsible_person: '供应商',
      output_documents: ['最后报价单'],
      quality_standards: '给予供应商合理的准备时间，报价密封完好',
      common_issues: ['准备时间过短', '报价程序不规范'],
      tips: '建议给予至少2个工作日的准备时间',
      risk_description: '最后报价时间过短可能影响供应商充分响应。应给予合理准备时间。'
    },
    '谈判小组确定成交供应商并发出成交通知书': {
      detailed_description: '谈判小组根据评审报告和供应商最后报价，按照谈判文件规定的确定成交供应商的原则确定成交供应商，并发出成交通知书。',
      required_materials: ['评审报告', '最后报价', '成交通知书模板'],
      responsible_person: '谈判小组',
      output_documents: ['成交确认书', '成交通知书'],
      quality_standards: '严格按照评审报告推荐顺序确定，程序规范',
      common_issues: ['未按推荐顺序确定', '程序不规范'],
      tips: '严格按照谈判文件规定的原则执行',
      risk_description: '未按评审报告推荐顺序确定成交供应商可能引发投诉。需严格按程序执行。'
    },
    '签订合同': {
      detailed_description: '成交通知书发出后30日内，按照谈判文件和成交供应商的响应文件签订书面合同。合同应如实反映谈判成果，包括谈判过程中的实质性变动内容。',
      required_materials: ['成交通知书', '谈判文件', '响应文件', '合同草案'],
      responsible_person: '采购人授权代表',
      output_documents: ['政府采购合同'],
      quality_standards: '合同内容与谈判结果一致',
      common_issues: ['合同与谈判结果不一致'],
      tips: '签订前逐项核对谈判成果是否全部体现在合同中',
      risk_description: '合同价格与谈判结果不一致可能导致审计风险。合同须如实反映谈判成果。'
    }
  },
  'inquiry': {
    '需求部门确认采购需求并制定技术参数': {
      detailed_description: '需求部门明确询价采购项目的具体需求和技术参数。询价采购适用于货物规格标准统一、现货货源充足且价格变化幅度小的采购项目，因此技术参数应统一、明确。',
      required_materials: ['采购需求申请表', '技术规格书'],
      responsible_person: '需求部门负责人',
      output_documents: ['采购需求确认书'],
      quality_standards: '技术规格标准统一，便于供应商报价比较',
      common_issues: ['规格标准不统一', '技术参数不够明确'],
      tips: '选择市场通用的规格型号，便于横向比较',
      risk_description: '询价项目规格标准不统一可能导致报价无法横向比较。需统一技术参数。'
    },
    '采购部门编制询价文件并确定供应商名单': {
      detailed_description: '采购部门编制询价文件，并从符合资格条件的供应商中确定不少于3家的供应商名单。供应商应具备相应资质和供货能力。',
      required_materials: ['采购需求确认书', '询价文件模板', '供应商资质材料'],
      responsible_person: '采购部门项目经理',
      output_documents: ['询价文件', '供应商名单'],
      quality_standards: '供应商资质审查严格，数量不少于3家',
      common_issues: ['供应商资质审核不严', '数量不足'],
      tips: '可参考以往的合格供应商名单',
      risk_description: '供应商资质审核不严可能导致不合格供应商参与报价。需做好前置审查。'
    },
    '发出询价通知书至确定的3家以上供应商': {
      detailed_description: '向确定的3家以上供应商发出询价通知书。询价通知书发出后，不得擅自修改内容。确需修改的，应在提交报价截止时间前通知所有被邀请的供应商。',
      required_materials: ['询价文件', '询价通知书', '供应商联系信息'],
      responsible_person: '采购部门信息发布专员',
      output_documents: ['询价通知书', '送达确认回执'],
      quality_standards: '通知送达所有供应商，修改内容同步通知',
      common_issues: ['发出后擅自修改', '修改未通知所有供应商'],
      tips: '发出前仔细审核，避免后续修改',
      risk_description: '询价文件发出后擅自修改内容可能影响报价公平性。修改需通知所有供应商。'
    },
    '供应商一次报出不得更改的价格': {
      detailed_description: '供应商按照询价通知书的要求，一次性报出不得更改的价格。询价采购只允许一次报价，供应商应充分考虑各项成本后报价。',
      required_materials: ['询价通知书', '报价单'],
      responsible_person: '供应商',
      output_documents: ['报价单'],
      quality_standards: '报价一次有效，不得更改',
      common_issues: ['报价超出预算', '报价后要求修改'],
      tips: '建议提前进行市场价格调研，设置合理的预算上限',
      risk_description: '供应商报价超出预算导致采购失败。建议提前进行市场价格调研。'
    },
    '采购部门比较供应商报价并推荐成交候选人': {
      detailed_description: '采购部门在满足采购需求的前提下，按照报价由低到高的顺序推荐成交候选人。询价采购以价格为主要评审因素，但也要综合考虑供应商的资质和服务能力。',
      required_materials: ['供应商报价单', '评审表'],
      responsible_person: '采购部门评审人员',
      output_documents: ['评审报告', '成交候选人推荐表'],
      quality_standards: '价格比较客观公正，推荐程序规范',
      common_issues: ['仅比较价格忽略其他因素'],
      tips: '在价格相同的情况下，可综合考虑交货期、售后服务等因素',
      risk_description: '仅比较价格忽略其他因素可能导致采购质量不达标。需综合考虑性价比。'
    },
    '确定成交供应商并向其发出成交通知书': {
      detailed_description: '采购部门根据评审报告确定成交供应商，并向其发出成交通知书，同时通知未成交供应商。',
      required_materials: ['评审报告', '成交通知书模板'],
      responsible_person: '采购部门项目经理',
      output_documents: ['成交通知书', '未成交通知书'],
      quality_standards: '通知书内容准确，及时发出',
      common_issues: ['供应商拒绝签约'],
      tips: '可考虑收取一定金额的履约保证金',
      risk_description: '成交通知书发出后供应商拒绝签约。可考虑收取保证金降低风险。'
    },
    '签订合同': {
      detailed_description: '成交通知书发出后30日内，按照询价通知书和成交供应商的报价文件签订书面合同。合同应涵盖询价文件的全部要求。',
      required_materials: ['成交通知书', '询价文件', '报价文件', '合同草案'],
      responsible_person: '采购人授权代表',
      output_documents: ['政府采购合同'],
      quality_standards: '合同条款涵盖询价文件全部要求',
      common_issues: ['合同未涵盖全部要求'],
      tips: '签订前逐项核对询价文件内容',
      risk_description: '合同条款未涵盖询价文件全部要求可能导致履约争议。应逐项核对确认。'
    }
  },
  'single_source': {
    '需求部门确认采购需求并制定技术参数': {
      detailed_description: '需求部门明确单一来源采购项目的具体需求和技术参数。由于单一来源采购缺乏竞争对比，需求部门应加强成本核算，确保采购价格公允。',
      required_materials: ['采购需求申请表', '技术规格书', '成本分析报告'],
      responsible_person: '需求部门负责人',
      output_documents: ['采购需求确认书', '成本分析说明'],
      quality_standards: '需求明确，成本核算充分',
      common_issues: ['缺乏成本核算', '价格偏高'],
      tips: '建议参考历史采购价格或第三方评估',
      risk_description: '单一来源采购需求缺乏竞争性对比，可能价格偏高。需加强成本核算。'
    },
    '法务部门进行唯一性论证并出具报告': {
      detailed_description: '法务部门或专业机构对采用单一来源采购方式的唯一性进行论证，出具书面论证报告。论证报告应详细说明只能从唯一供应商处采购的理由。',
      required_materials: ['采购需求', '唯一性分析材料', '市场调研报告'],
      responsible_person: '法务部门',
      output_documents: ['唯一性论证报告'],
      quality_standards: '论证充分、理由详实，有书面报告',
      common_issues: ['论证不够充分', '报告不够详实'],
      tips: '论证报告应包含市场分析、技术壁垒、专利情况等内容',
      risk_description: '唯一性论证不充分可能导致采购方式选择被质疑。论证报告需详实充分。'
    },
    '财务部门预算审核及资金审批': {
      detailed_description: '财务部门对单一来源采购项目的预算进行审核，确认资金到位情况和采购金额的合理性。',
      required_materials: ['采购需求', '预算申请表', '资金到位证明'],
      responsible_person: '财务部门',
      output_documents: ['预算审核意见', '资金审批表'],
      quality_standards: '预算审核严格，资金落实到位',
      common_issues: ['预算与实际需求差距大'],
      tips: '提前与需求部门沟通，确保预算精准',
      risk_description: '预算金额与实际采购需求差距过大可能需要调整。应确保预算精准。'
    },
    '采购部门编制单一来源采购文件': {
      detailed_description: '采购部门根据需求和唯一性论证报告，编制单一来源采购文件。采购文件应充分体现单一来源采购的合理性，并完整论证说明。',
      required_materials: ['采购需求', '唯一性论证报告', '预算审核意见'],
      responsible_person: '采购部门项目经理',
      output_documents: ['单一来源采购文件'],
      quality_standards: '采购文件内容完整，论证充分',
      common_issues: ['未充分体现唯一性'],
      tips: '引用唯一性论证报告的核心内容',
      risk_description: '采购文件中未充分体现单一来源合理性可能影响审批。需完整论证说明。'
    },
    '单一来源采购公示3个工作日': {
      detailed_description: '在指定媒体上公示单一来源采购项目，公示期不少于3个工作日。公示内容包括采购项目名称、拟采购的货物或服务内容、采用单一来源采购方式的原因及说明、拟定的唯一供应商名称等。',
      required_materials: ['单一来源采购文件', '唯一性论证报告', '公示申请表'],
      responsible_person: '采购部门信息发布专员',
      output_documents: ['单一来源采购公示', '异议处理记录'],
      quality_standards: '公示内容完整，公示期不少于3个工作日',
      common_issues: ['公示期不足', '异议处理不及时'],
      tips: '安排专人负责异议处理，建立快速响应机制',
      risk_description: '公示期间收到异议未妥善处理可能导致采购中止。需建立异议处理机制。'
    },
    '与供应商协商谈判并签订合同': {
      detailed_description: '公示期满且无异议或异议已妥善处理后，采购人与唯一供应商进行协商谈判，就价格、服务条款等进行磋商，最终签订采购合同。由于缺乏竞争，采购人应参考历史价格或第三方评估价格进行议价。',
      required_materials: ['公示结果', '历史采购价格', '合同草案'],
      responsible_person: '采购人授权代表',
      output_documents: ['谈判记录', '政府采购合同'],
      quality_standards: '协商过程有记录，合同价格公允合理',
      common_issues: ['议价能力弱', '价格偏高'],
      tips: '参考历史采购价格或第三方评估价格进行议价',
      risk_description: '缺乏竞争导致议价能力弱。建议参考历史采购价格或第三方评估价格。'
    }
  }
};

let updated = 0;
const [allNodes] = await conn.execute(
  'SELECT id, name, category FROM process_nodes WHERE is_current=1'
);

for (const [categoryKey, nodes] of Object.entries(nodeData)) {
  const categoryPattern = `method-${categoryKey}`;
  const categoryNodes = allNodes.filter(n => n.category === categoryPattern);

  for (const [nodeName, data] of Object.entries(nodes)) {
    for (const node of categoryNodes) {
      if (node.name === nodeName) {
        await conn.execute(
          `UPDATE process_nodes SET 
           detailed_description = ?, required_materials = ?, responsible_person = ?,
           output_documents = ?, quality_standards = ?, common_issues = ?, tips = ?,
           risk_description = ?
           WHERE id = ?`,
          [
            data.detailed_description,
            JSON.stringify(data.required_materials),
            data.responsible_person,
            JSON.stringify(data.output_documents),
            data.quality_standards,
            JSON.stringify(data.common_issues),
            data.tips,
            data.risk_description,
            node.id
          ]
        );
        updated++;
        console.log(`✅ [${categoryKey}] ${nodeName}`);
      }
    }
  }
}

console.log(`\n共更新 ${updated} 个节点的详细预设数据`);
await conn.end();
