import * as z from 'zod';

export const profileSchema = z.object({
  firstname: z.string().min(3, { message: '产品名称至少 3 个字符' }),
  lastname: z.string().min(3, { message: '产品名称至少 3 个字符' }),
  email: z.email({ message: '请输入有效的邮箱地址' }),
  contactno: z.coerce.number(),
  country: z.string().min(1, { message: '请选择分类' }),
  city: z.string().min(1, { message: '请选择分类' }),
  // jobs array is for the dynamic fields
  jobs: z.array(
    z.object({
      jobcountry: z.string().min(1, { message: '请选择分类' }),
      jobcity: z.string().min(1, { message: '请选择分类' }),
      jobtitle: z.string().min(3, { message: '产品名称至少 3 个字符' }),
      employer: z.string().min(3, { message: '产品名称至少 3 个字符' }),
      startdate: z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
        message: '开始日期格式应为 年-月-日（YYYY-MM-DD）'
      }),
      enddate: z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
        message: '结束日期格式应为 年-月-日（YYYY-MM-DD）'
      })
    })
  )
});

export type ProfileFormValues = z.infer<typeof profileSchema>;
