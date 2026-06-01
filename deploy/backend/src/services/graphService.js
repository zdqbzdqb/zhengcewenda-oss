import { graphRepository } from '../models/mysqlModel.js';

export const graphService = {
  // 获取完整流程图（支持按采购类型过滤）
  async getProcessFlow(procurementType = null) {
    return await graphRepository.getProcessFlow(procurementType);
  },

  // 获取单个节点详情
  async getNodeById(nodeId) {
    return await graphRepository.getNodeById(nodeId);
  },

  // 创建节点
  async createNode(nodeData) {
    return await graphRepository.createNode(nodeData);
  },

  // 更新节点
  async updateNode(nodeId, nodeData) {
    return await graphRepository.updateNode(nodeId, nodeData);
  },

  // 创建关系
  async createRelationship(fromId, toId, relType = 'NEXT', conditionText = null) {
    return await graphRepository.createRelationship(fromId, toId, relType, conditionText);
  }
};

export default graphService;
