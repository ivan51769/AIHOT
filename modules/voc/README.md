# 用户反馈

/voc 的站点数据入口当前为空。三防站现有公开数据来自新闻、事件、报告和参数抽取，未接入带独立原评链接的评论数据。/voc?sample=reddit 仅使用人工核验的 Reddit 节选供验收。两条有明确归属的反馈各对应一条复测建议，两条归属不明的反馈用于核验排除规则。验收数据不会写入业务库。

analysis.ts 接收带来源和经核验型号依据的 Review 记录。未来接入实际数据时，只传入已核验归属的具体型号匹配，证据使用原评文字或带链接的单型号上下文。品牌、系列、多个候选、归属冲突和混评标记进入待确认。只通过门槛的反馈可累加型号、痛点样本数并作为建议证据。每条建议的 verification 记录可复测的要求。

界面和证据组织参考 VoC Platform v1.3.12 的 static/index.html、advisor.py、analyzer.py 与 database.py。版权归 RugOne Team，许可见 LICENSE。
