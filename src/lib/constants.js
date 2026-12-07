export const HDR = ["用例编号","所属产品","所属模块","所属场景","用例名称","前置条件","步骤","预期","优先级","用例类型","适用阶段","用例状态","执行时间"];
export const HDR_FULL = ["所属产品","所属模块","相关研发需求","所属场景","用例名称","前置条件","步骤","预期","优先级","用例类型","适用阶段","用例状态","执行备注","用例编号","执行时间"];
export const STATUS_OPTS = ["未执行","通过","失败","阻塞"];
export const DIFF_FIELDS = [
  ["product","所属产品"],["module","所属模块"],["req","相关需求"],["scenario","所属场景"],
  ["precondition","前置条件"],["steps","步骤"],["expected","预期"],["priority","优先级"],
  ["type","用例类型"],["phase","适用阶段"],["status","用例状态"],["note","执行备注"],
];
export const COL_NAMES = ["选择","编号","优先级","用例状态","用例名称","所属模块","所属场景","用例类型","适用阶段","前置条件","步骤","预期","相关需求","操作"];
export const COL_DEFAULTS = [34,50,64,76,180,110,96,78,78,150,200,200,96,92];
export const LS = {
  state: "tc_app_state_v2", side: "tc_app_side_v1", collapse: "tc_app_collapsed_v1",
  colw: "tc_colw_v4", colhidden: "tc_colhidden_v2", colhiddenOld: "tc_colhidden_v1",
  trash: "tc_trash_v1", execdaily: "tc_exec_daily_v1",
};
