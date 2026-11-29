import request from "./request";

// 用户登录参数
export interface LoginParams {
  username?: string;
  password?: string;
  phone?: string;
  code?: string;
  captchaToken?: string;
  rememberMe?: boolean;
}

// 用户注册参数（只需邮箱/手机号 + 密码）
export interface RegisterParams {
  username: string;  // 邮箱或手机号
  password: string;
}


// 登录响应
export interface LoginResponse {
  // 兼容两种后端返回格式
  token?: string;           // 方式 A
  userVo?: {
    id: string;
    userName: string;
    avatar?: string;
    email?: string;
    phone?: string;
  };
  accessToken?: string;     // 方式 B
  refreshToken?: string;
  user?: {
    id: string;
    username: string;
    avatar?: string;
    email?: string;
    phone?: string;
    role?: string;
  };
}

/**
 * 用户登录
 * TODO 后端接口：POST /auth/login
 * 请求体：{ username?, password?, phone?, code? }
 * 响应：{ code: 200, data: LoginResponse }
 */
export const login = (data: LoginParams) => {
  return request<LoginResponse>({
    url: "/auth/login",
    method: "post",
    data,
  });
};

/**
 * 用户注册
 * TODO 后端接口：POST /auth/register
 * 请求体：{ account, password }
 * 响应：{ code: 200, data: { id, ... } }
 */
export const register = (data: RegisterParams) => {
  return request({
    url: "/auth/register",
    method: "post",
    data,
  });
};

/**
 * 发送验证码（保留，供登录手机号模式使用）
 * TODO 后端接口：POST /auth/send-code
 * 请求体：{ phone }
 * 响应：{ code: 200 }
 */
export const sendVerifyCode = (phone: string) => {
  return request({
    url: "/auth/send-code",
    method: "post",
    data: { phone },
  });
};



/**
 * 退出登录
 * TODO 后端接口：POST /auth/logout
 * 响应：{ code: 200 }
 */
export const logout = () => {
  return request({
    url: "/auth/logout",
    method: "post",
  });
};

/**
 * 获取用户信息
 * TODO 后端接口：GET /auth/user-info
 * 响应：{ code: 200, data: UserInfo }
 */
export const getUserInfo = () => {
  return request({
    url: "/auth/user-info",
    method: "post",
  });
};

/**
 * 修改密码
 * TODO 后端接口：POST /auth/change-password
 * 请求体：{ oldPassword, newPassword }
 * 响应：{ code: 200 }
 */
export const changePassword = (data: {
  oldPassword: string;
  newPassword: string;
}) => {
  return request({
    url: "/auth/change-password",
    method: "post",
    data,
  });
};

/**
 * 重置密码（忘记密码）
 * TODO 后端接口：POST /auth/reset-password
 * 请求体：{ phone, code, newPassword }
 * 响应：{ code: 200 }
 */
export const resetPassword = (data: {
  phone: string;
  code: string;
  newPassword: string;
}) => {
  return request({
    url: "/auth/reset-password",
    method: "post",
    data,
  });
};
